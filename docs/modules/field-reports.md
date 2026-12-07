---
type: module
updated: 2026-12-03
module: field-reports
paths:
  - src/actions/reports/index.ts
  - src/actions/population-categories/index.ts
  - src/lib/report-photos.ts
  - src/lib/report-caller.ts
  - src/components/hooks/use-reports.ts
  - src/components/hooks/use-population-categories.ts
  - src/app/(admin)/reports
  - src/app/(ert)/report
tags: [module]
---

# Field reports

A field report (status report) is one ERT team leader's headcount, casualties, missing persons and building damage for one cluster during one event, with optional photos of the damage and of each casualty's injury. ERT Members file it from `/report` on their phone, one per member per ongoing event, and it can be queued offline. Administrators and Super Admins see every report in scope on `/reports` and can add, edit or delete reports there.

**Related:** [[architecture]] · [[events]] · [[offline-pwa]] · [[settings-lookups]] · [[auth]] · [[campus-scoping]] · [[bystander-reports]] · [[database]]

## Where it lives

| Path                                                    | What it holds                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/actions/reports/index.ts`                          | Report CRUD, ERT "my report" reads, casualty and missing person rows     |
| `src/actions/population-categories/index.ts`            | Headcount field catalog and per-campus assignment                        |
| `src/lib/report-photos.ts`                              | Server-only Storage helpers for the private `report-photos` bucket       |
| `src/lib/report-caller.ts`                              | `checkReportCaller`: who may write to a report (pure, tested)            |
| `src/app/(admin)/reports/_components/report-photos.tsx` | `ReportPhotos`: the admin drawer's Photos section                        |
| `src/components/hooks/use-reports.ts`                   | Query/mutation hooks for reports, casualties, missing persons            |
| `src/components/hooks/use-population-categories.ts`     | Hooks for headcount fields (also used by Settings)                       |
| `src/app/(admin)/reports/page.tsx`                      | `/reports` list: search, event and cluster filters, server paging        |
| `src/app/(admin)/reports/_components/report-drawer.tsx` | `ReportDrawer`: admin Add report / Edit report                           |
| `src/app/(ert)/report/page.tsx`                         | `/report`: picks which screen the ERT member sees                        |
| `src/app/(ert)/report/_components/report-form.tsx`      | `ErtReportForm`: the one-page status report                              |
| `src/app/(ert)/report/_components/submitted-report.tsx` | `SubmittedReport`: read view, people still editable                      |
| `src/app/(ert)/report/_components/notice-screens.tsx`   | `NoOngoingEvent`, `OfflineFirstLoad`, `SavedOffline`, `ReportLoadFailed` |
| `src/app/(ert)/report/_lib/draft.ts`                    | `loadDraft` / `saveDraft` / `clearDraft` in `localStorage`               |
| `src/app/(ert)/_lib/use-field-queue.ts`                 | `useFieldQueue`: field reports waiting in IndexedDB                      |

## Data

- `Report` (`reports`): `event_id`, `user_id`, `cluster_id`, `unit_id`, `latitude`, `longitude`, `location_name`, `damage_condition_id`, `damage_photo_paths` (max 3), `submitted_at`. Also 12 legacy count columns (`faculty_members`, `students`, ...).
- `ReportPopulationCount` (`report_population_counts`): one row per `(report_id, category_id)` with `count`.
- `ReportCasualty` (`report_casualties`): `name`, `age`, `sex`, `diagnosis`, `condition_id`, `photo_paths` (max 3, field reports only). `report_id` or `bystander_report_id` is set.
- Photos: object paths `<reportId>/<uuid>.jpg` in the private `report-photos` bucket. Columns, `CHECK`s and bucket come from `prisma/manual/DRRM-022-report-photos.sql`.
- `ReportMissingPerson` (`report_missing_persons`): `name`, `age`, `sex`. Shared with bystander reports the same way.
- `PopulationCategory` (`population_categories`): `code`, `name`, `is_active`. Site-wide catalog.
- `CampusPopulationCategory` (`campus_population_categories`): which fields a campus uses, with `sort_order`, `is_required`, `is_active`.
- Reads `DamageCondition`, `CasualtyCondition`, `Cluster`, `Unit`, `Event`.

## Server actions

`src/actions/reports/index.ts`. Actions on one report take the Supabase token first and allow only the report's owner or an admin whose scope covers its campus (`requireProfile` + `checkReportCaller`; `getReportPhotoUrls` is admins only). They return `{ ok: true, ... }` or `{ ok: false, error, retry }`, and the hooks in `use-reports.ts` throw on `ok: false`, so components see an ordinary query or mutation error. Every action checks its caller (DRRM-046): the reads too, and ids from the client are checked with `isUuid` before they reach a `where`. An owner can only change a report while its event is ongoing (`event_open` in `checkReportCaller`, #108); an admin whose scope covers the report may change it any time.

- `getReports(token, page, query?, campusId?, filters)`: admins only (`requireAdmin`), empty for anyone else. 10 per page, search on reporter, cluster, unit, event; filter by `eventId` / `clusterId`; the campus is the verified scope's (an Administrator's own, a Super Admin's pick or all), via `cluster.campus_id`.
- `getReport(token, id)`: `{ ok: true, report }`, the full report with people, damage and headcount.
- `createReport(token, data, photos?)`: parses `reportCreateSchema` first (#101): unknown keys are dropped (so an entry queued by an older app version still sends), nested people keep only their own fields, the lists are capped at `REPORT_LIST_MAX` before photos are sorted, and free text loses control characters (#111). Then `checkNewReport` (`src/lib/report-caller.ts`, #101/#108): the event must be on the caller's campus (an admin's: in scope), the cluster on the event's campus and a picked unit in that cluster; a member files only while the event is ongoing, or for a report sent on the phone before it ended (`sent_at` ≤ `ended_at`), and only once per event (checked again under a `users` row lock, so two sent at once can't both land). Admins in scope may add more, on any event. One nested create with missing persons, casualties and population counts (built from named fields, never a spread), as the verified caller (`requireProfile` + `checkReportCaller`): `user_id` is the caller's profile, and a payload whose `user_id` is another account answers `{ ok: false, retry: true }` (a shared phone). Returns `{ ok: true, id, photoCount }` or `{ ok: false, error, retry }`; a server fault is logged and answers `reportSaveFailure` (`retry: true` unless the event or cluster is gone), because production hides thrown messages. `data.id` is the report id, made once on the phone (`newUuid`) and kept by the offline queue: if that id is already the caller's report the call returns success without writing or uploading, and a unique violation from a concurrent replay counts as saved too (its uploads are removed). An id that is another account's report is refused (`retry: false`) without revealing anything about it. Older queued entries without an id get a server-made one. `photos` (FormData, see Rules) are uploaded inside the `try` so the rows hold the paths; the uploads are removed only when the row wasn't created. A `unit_name` (Unit → Other (please specify)) becomes the unit in that cluster, added when new (`unitIdForNameIn`, inside the save's transaction, so a report that isn't saved adds no unit; #101), so a queued report still replays as one payload. An optional `sent_at` (ms, capped at now) sets `submitted_at`: the offline queue passes the time the report was queued, so a report sent offline keeps its real time. Writes legacy columns through `mapPopulationCountsToLegacyColumns`.
- `saveReportEdits(token, id, data, photos?)`: returns `{ ok: true, report, photoCount }`; a schema failure is `{ ok: false, error, retry: false }`. The owner may edit only while the event is ongoing; the cluster must be on the event's campus and a picked unit in it. Validates with `reportEditSchema` (`src/lib/schemas.ts`): `reportSchema` minus `event_id` (casualties may carry their `id` and `photo_paths`, plus `removed_casualty_ids` and `damage_photo_paths`), with both casualty lists capped at `REPORT_LIST_MAX` (DRRM-051); resolves `unit_name` the same way, inside its transaction (#101). Before any upload, `canonicalCasualtyEdits` (`src/lib/report-photo-edits.ts`) lower-cases every casualty id and refuses (`retry: false`) an edit that names one casualty twice or both keeps and removes it, because each copy would take its own uploads and only one write would keep them, leaving the rest in Storage with nothing pointing at them (DRRM-052, #145). `damage_photo_paths` and a casualty's `photo_paths` are the saved photos to keep (unset keeps all); only paths already on that place count. New photos in `photos` (named as for `createReport`) are uploaded first, at most as many as fit beside the kept ones (`newPhotoRoom`). In one interactive transaction it locks the report row (`SELECT ... FOR UPDATE`), reads the photos of `removed_casualty_ids` and the saved photos again, merges each place (`mergePhotoPaths` in `src/lib/report-photo-edits.ts`), replaces headcount and missing rows, updates casualties that kept their id, adds new ones and deletes only `removed_casualty_ids`. A casualty added since the form loaded keeps its row and photos; a casualty id not on the report takes no uploads. After commit it deletes the removed casualties' photos, photos taken off and uploads that didn't fit; if the write fails, only the uploads. `photoCount` is how many new photos were saved.
- `deleteReport(token, id)`: `{ ok: true }`. In one transaction locks the report, reads its photo paths and deletes it; the photos go after commit. A refused caller never reaches the delete.
- `getReportPhotoUrls(token, reportId)`: one-hour signed URLs, `{ ok, damage, casualties: [{ id, name, condition, urls }], byPath }` (`byPath`: link by storage path, for Edit report), for an admin (`requireAdmin`) with the report's campus in scope; `{ ok: false, error, retry }` on every failure (the check and lookup sit inside the `try`).
- `getMyReportForOngoingEvent(token)`: the signed-in member's latest report on any Ongoing event (the user comes from the token, #87).
- `getMyLatestReport(token)`: the signed-in member's last report on any event, shown when nothing is ongoing.
- `createReportCasualty(token, data, photos?)` returns `{ ok: true, id, photoCount }`, `deleteReportCasualty(token, id)` returns `{ ok: true }` and also deletes its photos. Only the report's owner or an admin whose scope covers the report's campus may (`checkReportCaller`); anyone else gets `{ ok: false, error, retry }`. The hooks throw on `ok: false`.
- `getReportCasualties(token, reportId)` returns `{ ok: true, casualties }`, `createReportMissingPerson(token, data)` `{ ok: true, missingPerson }` (it writes only the `missingPersonSchema` fields plus `report_id`; invalid data is `{ ok: false, retry: false }`), `deleteReportMissingPerson(token, id)` `{ ok: true }` (it looks up the row's report first). Single-row reads and edits used after submit, checked with `checkReportCaller`.
- `getReportMissingPersons(token, reportId)`: `{ ok: true, missingPersons }` for the report's owner (also after the event ended) or an in-scope admin.

`src/actions/population-categories/index.ts`: `getPopulationCategories`, `createPopulationCategory`, `updatePopulationCategory`, `getCampusPopulationCategories(campusId)` (active, ordered; used by the forms), `getCampusPopulationCategoryAssignments`, `getCampusPopulationCategoryCounts`, `addCampusPopulationCategory` (upsert, re-activates; picks the next place under a `campus` row lock), `updateCampusPopulationCategory`, `deleteCampusPopulationCategory`, `reorderCampusPopulationCategories`. These revalidate `/settings/population-fields`. The reads stay public (the forms show a campus's fields); every write takes the token and returns `{ ok } | { ok: false, error }` (DRRM-047): an admin, for a campus in scope, with strict allowlists. A field's code is fixed once made. An Administrator may edit a field only while no other campus links to it and no other campus's report or bystander report has a headcount for it (`canEditPopulationField`, `src/lib/population-field-access.ts`); otherwise a Super Admin does. `updatePopulationCategory` checks this; the payloads are the strict `populationCategory*Schema` / `campusPopulationLinkUpdateSchema` in `src/lib/schemas.ts`. A reorder must name links of one campus in scope (at most 100).

## Client side

- `/reports` (admin). Uses `useReports`, `useDeleteReport`, `useEvents`, `useSettingsTable('clusters')`, scoped by `useScopedCampusId()`. The whole row (and the phone card) opens the report in `ReportDrawer`, as Edit does (`DataTable onRowClick`; the reporter's name is the row's button, `NameCell opensRow`). The Event column shows the campus logo (26 px), the event and the campus under it (DRRM-035).
- `ReportDrawer` (admin). Add picks an ongoing event from `useOngoingEventOptions`; cluster, units and headcount fields follow that event's campus. Unit is optional: No unit first, Other (please specify) last, which opens Unit name and sends `unit_name`. Edit uses `useSaveReportEdits`.
- `/report` (ERT). Guarded by `useErtAccess`, with its queries behind the guard. Shows, in order: `SubmittedReport` if `useMyReport` finds one; `SavedOffline` if a pending queued report for this user exists; `OfflineFirstLoad`; `ReportLoadFailed` (Try again) if the events failed to load or the member's report hit a server fault; `NoOngoingEvent` (with past report via `getMyLatestReport`); else `ErtReportForm`. A dropped connection on the member's report still opens the form, which can save offline. Ongoing events are polled every 30 s.
- `ErtReportForm` saves a draft to `localStorage` key `irs:ert-report-draft:<userId>` after each change and drops it if its event is no longer ongoing. Photos aren't in the draft (only their count, so a restored draft says to add them again).
- Photos: up to 3 of the damage under the damage tiles, and up to 3 per casualty in the casualty `PeopleDrawer` (its `photos` prop), via the shared `PhotoField` ([[bystander-reports]]) at 1280 px. A field takes no more once the report's photos reach `REPORT_PHOTO_BUDGET_BYTES` (3.5 MB), and doesn't add a prepared photo over `REPORT_PHOTO_MAX_BYTES` (1.5 MB, also the server's per-file cap). A casualty's line shows "· n photos". When `photoCount` comes back lower than the photos sent, the ERT form and `SubmittedReport` show a warning toast.
- `PeopleDrawer` releases photo object URLs: for a person added in this visit and then removed, for the draft and this visit's people on Cancel, and for people passed in once a save takes them off. `onSave` may return a Promise; `false` or a rejection keeps the drawer open with the list as entered.
- After submit, `SubmittedReport` lets the member add or remove missing persons and casualties through the single-row hooks. Casualties are saved as a diff (remove the ones taken off, add the new ones with photos), so saved casualties keep their photos. The drawer stays open until every request has settled and succeeded. A new casualty saved by an earlier try is remembered (by entry), so trying again doesn't add it twice. Saved new casualties' photo URLs are revoked. Members see photo counts only, never the photos.
- `ReportDrawer` (admin Add / Edit report): photos of the damage under Structural damage and of each casualty's injury in the casualty `PeopleDrawer` (`photos`, `allowEdit`: an Edit button per person loads them into the form, keeping their id), as on the ERT form. Edit waits for `useReportPhotoUrls` (stale after 50 min) when the report has photos, then shows them (`PhotoField` `saved`, `CasualtyEntry.savedPhotos`) with remove buttons; a removed photo is deleted only when the report saves. If the links fail, the form still opens and those photos are kept and can't be removed. New photos go with `createReport` (or the offline queue) on Add and with `saveReportEdits` on Edit, within `REPORT_PHOTO_BUDGET_BYTES`; a warning toast says when fewer were saved. Edit sends `removed_casualty_ids` (the ids it loaded minus the ones kept). The read-only drawer (`ReportDetails`) keeps the `ReportPhotos` section; the hook throws on `{ ok: false }`, so a failure isn't cached and `ReportPhotos` shows the query error.
- A sent report (now, or from the offline queue) calls `useRateAppStore.reportSent()`, so `RateAppDialog` in `ErtFrame` asks to rate the app until the member has opened the form; Rate the app is also in the account menu ([[design-system]]).

## Rules and gotchas

- New reports go through `createReport` with everything nested in one payload, because the offline queue replays a single call. Keep new report data bundled that way. Photos ride along as `File`s named by place, `damage-1.jpg` or `casualty-<i>-1.jpg` (`reportPhotoFiles`, `toReportPhotoFormData`, `groupReportPhotos` in `src/lib/utils.ts`); the queue keeps the names.
- One `createReport` carries at most `REPORT_PHOTO_BUDGET_BYTES` of photos: Vercel refuses a request body over 4.5 MB, whatever `bodySizeLimit` says. The server drops photos past the budget or past 3 per place, and a photo that fails never blocks the report.
- Casualty photos are health information: only `getReportPhotoUrls` signs them, for admins. Keep them out of exports. `report-photos.ts` is server-only, like `bystander-photos.ts`.
- Deleting a casualty, report or event ([[events]]) deletes its photos (best effort, after the row). Report and event deletes and edits read the paths inside the same transaction as the delete, after a `FOR UPDATE` lock, so a casualty or report inserted meanwhile waits instead of leaving its photos behind. `photoBucket().remove` deletes in chunks of 1000 paths.
- Signed photo URLs (`/storage/v1/object/sign/`) are `NetworkOnly` in the service worker ([[offline-pwa]]), so photos never land in Cache Storage.
- Offline: both forms call `queueFieldReport` when `navigator.onLine` is false or `isNetworkError(err)` is true (the ERT form with its photo files as attachments). Both put the report `id` in the payload before the first online try and queue that same object. `OfflineQueueProvider` replays with `createReport(token, payload, toReportPhotoFormData(photos))`, only for the signed-in account's own entries (or ones with no `user_id`); a `retry` answer keeps the entry pending. Editing is online-only.
- The ERT form updates the pending count with `getAllQueuedCount()`. The admin `ReportDrawer` sums only bystander + field queue counts, so it leaves out queued assessments.
- "One report per member per event" and "members report only on an ongoing event of their campus" are enforced on the server (`checkNewReport`, DRRM-046). A report queued offline still sends after the event ends if it was queued before `ended_at`; otherwise the queue marks it failed with the reason.
- `getMyReportForOngoingEvent` does not take an event id. With two ongoing events it returns the newest report on either.
- The ERT page guards itself (signed out → `/signin`, admins → `/dashboard`, incomplete profile → `ProfileSetup`).
- Legacy flat count columns are still written for the 12 original codes (transitional shim in `src/lib/utils.ts`).
- Campus headcount fields are soft-removed (`is_active = false`) because old reports point at the category. `deleteCampusPopulationCategory` removes only the assignment row.
- `ReportDrawer`'s `readOnly` prop shows a report as text (`report-details.tsx`). Only the event drill-down on a completed event uses it ([[events]]). `/reports` still edits for admins; for members, `saveReportEdits` and the casualty / missing-person writes refuse a report whose event isn't ongoing.
- `saveReportEdits` replaces headcount and missing-person rows, so their ids change on every edit; casualties keep theirs.

## Decisions

- [[0001-server-actions-only]]: reports are read and written only through server actions.
- [[0004-offline-queue-bundled-create]]: `createReport` takes casualties, missing persons and counts in one call.
- [[0009-table-driven-settings]]: casualty and damage conditions come from the generic lookup tables.
