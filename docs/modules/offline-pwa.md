---
type: module
module: offline-pwa
updated: 2026-12-03
verified: true
paths:
  - src/lib/offline-queue.ts
  - src/lib/offline-flush.ts
  - src/lib/offline-cache.ts
  - src/components/pwa
  - src/store/offline-queue.store.ts
  - src/app/~offline
  - next.config.ts
  - public/manifest.json
tags: [module]
---

# Offline and PWA

The app installs as a PWA and keeps working on a weak or missing connection. New field reports, bystander reports and building assessments submitted offline are saved in IndexedDB on the device and sent again when the connection returns. ERT Members and bystanders rely on it most; the admin Add report drawer uses the same field report queue.

**Related:** [[architecture]] · [[field-reports]] · [[bystander-reports]] · [[assessments]] · [[database]] · [[design-system]] · [[routes]]

## Essentials

Read this before touching report or assessment submits, the service worker, `next.config.ts` or anything stored on the device.

- **PWA:** `@ducanh2912/next-pwa` in `next.config.ts`, disabled in dev, with the offline fallback page `/~offline`. The production build must stay `next build --webpack`, because next-pwa needs it. Don't switch to Turbopack ([[0003-webpack-build-for-pwa]]).
- **When to queue:** a new report submitted with no connection, or that fails the way a network failure does (`isNetworkError`), is stored in IndexedDB by `src/lib/offline-queue.ts` (database version 3).
- **Three queues:**
  - Field reports: the admin Add report drawer `ReportDrawer` and the ERT `ErtReportForm`, both sending through `createReport`.
  - Bystander reports: `createBystanderReport`.
  - Building assessments: `createAssessment`.
- **Two plain stores** for the assessment form:
  - `assessment-drafts`: drafts in progress, keyed by `client_ref`.
  - `assessment-cache`: the checklist, form setup and off-campus location list, so the form opens offline.
- **Pending count:** `getAllQueuedCount()` counts all three queues. The provider, the ERT report form, the assessment hub and `useSubmitAssessment` set the count with it. Two callers don't:
  - The admin `ReportDrawer` sets bystander + field counts (`report-drawer.tsx`).
  - The bystander form sets `getQueuedReportCount()` only (`bystander-report-form.tsx`).

  The provider writes `getAllQueuedCount()` again on its next flush.

- **Replay:** `OfflineQueueProvider` (`src/components/pwa/`, mounted in `src/components/providers.tsx`) replays the queues on the `online` event, on mount and every 45 s. A network error stops the flush and leaves entries queued. A server-side rejection marks the entry `failed`, and failed entries are never retried automatically. `flushOne` passes `submit` the entry too; field reports replay with `sent_at: entry.createdAt`, so `Report.submitted_at` is when the report was sent on the phone.
- **State:** connectivity and the pending count live in `useOfflineQueueStore`.
- **Online only:** editing an existing report.
- **Bundled creates:** the queue replays a single create payload, so `createReport` takes casualties, missing persons and population counts nested in one call. Keep new-report data bundled that way ([[0004-offline-queue-bundled-create]]).

## Where it lives

| Path                                            | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next.config.ts`                                | `withPWA(...)` from `@ducanh2912/next-pwa`: service worker to `public/`, disabled in development, `fallbacks.document: '/~offline'`, the photo `NetworkOnly` and `ert-pages` runtime cache rules, `serverActions.bodySizeLimit: '8mb'`, and `headers()`: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (camera and location for this site only, no microphone), HSTS, and a `Content-Security-Policy-Report-Only` listing the Supabase, CARTO, Nominatim and Google photo origins (DRRM-049, #104; switch it to enforcing once the console shows no reports) |
| `public/manifest.json`                          | PWA manifest: `id` and `scope` `/`, `start_url` `/signin` (which sends a signed-in user on to `/home` or `/dashboard`), a description, white `theme_color`, the 192 and 512 icons (`purpose: any`) and `icon-maskable-512.png` (the shield inside the middle 80% on maroon, `purpose: maskable`). Linked from `src/app/layout.tsx` metadata (DRRM-041)                                                                                                                                                                                                                                                    |
| `src/lib/offline-queue.ts`                      | IndexedDB database `irs-offline-queue` (version 3), the three queues, the draft and cache stores, `isNetworkError`, `getAllQueuedCount`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/lib/offline-flush.ts`                      | `flushOne`: replays one queue (pure, tested in `offline-flush.test.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/lib/offline-cache.ts`                      | `withTimeout`, `cachedFetch`: read through the local cache when offline or slow (tested in `offline-cache.test.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/components/pwa/offline-queue-provider.tsx` | `OfflineQueueProvider`: tracks connectivity, keeps the count, flushes all queues                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/components/pwa/install-prompt.tsx`         | `InstallPrompt`: the install card (native `beforeinstallprompt`, or Add to Home Screen steps on iOS)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/components/providers.tsx`                  | Mounts `InstallPrompt` and `OfflineQueueProvider` inside `AuthProvider`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/store/offline-queue.store.ts`              | `useOfflineQueueStore` (Zustand)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/app/~offline/page.tsx`                     | Fallback page shown by the service worker for an uncached page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Data

No Prisma models of its own. It holds client-side copies of what later becomes `Report` (`reports`), `bystander_reports` and `Assessment` (`assessments`).

IndexedDB stores (`STORES` in `offline-queue.ts`):

- `reports` (key `id`): queued field reports, payload `ReportFormData & { user_id? }`, with photo `File`s in `attachments` (named `damage-1.jpg`, `casualty-<i>-1.jpg`; [[field-reports]]).
- `bystander-reports` (key `id`): queued bystander reports, with photo `Blob`s in `attachments`.
- `assessments` (key `id`): queued assessments, payload `AssessmentPayload`.
- `assessment-drafts` (key `client_ref`): assessment drafts in progress.
- `assessment-cache` (key `key`): `{ key, value, savedAt }`, e.g. `template:published`, `template:<version_id>`, `psgc:<PSGC_VERSION>`. The location list is about 2 MB, so unlike the others it isn't fetched again while a saved copy exists.

A queued entry is `QueuedEntry<TPayload>`: `id`, `createdAt`, `payload`, optional `attachments`, optional `summary` (`title`, `subtitle` for "waiting to send" lists), `status` (`pending` | `failed`), `errorMessage`.

`Assessment.client_ref` is unique per evaluator (`@@unique([evaluator_id, client_ref])`, DRRM-052), so a replayed assessment that already landed is not inserted twice, and `createAssessment` answers a replay only with the caller's own row: another account that used the same `client_ref` first can't make the draft look saved (#146). A queued field report carries its own `id` (made with `newUuid` before the first online try), which `createReport` uses as the report id, so a replay of a report that already landed is a no-op. Entries queued before that have no `id` and get a server-made one.

## Server actions

None of its own. The provider replays through other modules' actions:

- `createReport(await getAccessToken(), payload, toReportPhotoFormData(photos))` in `src/actions/reports` (field reports), through `submitQueuedFieldReport`. Like `createAssessment` it answers `{ ok, error, retry }`: `retry: true` (signed out, another account) is thrown as a `TypeError` so the entry stays pending.
- `createBystanderReport(payload, toBystanderPhotoFormData(photos))` in `src/actions/emergency-reports`. An `ok: false` answer (over the per-network limit, DRRM-049) is thrown as a `TypeError`, so the entry stays pending like a dropped connection.
- `createAssessment(await getAccessToken(), payload)` in `src/actions/assessments`. It answers `{ ok, error, retry }` instead of throwing; `submitQueuedAssessment` turns `retry: true` into a `TypeError` so the entry stays pending, and any other refusal into a normal `Error` so it is marked failed. Each send is capped at 30 s by `withTimeout`.

## Client side

- `OfflineQueueProvider` flushes on mount when `navigator.onLine`, on the `online` event, and every 45 s (`RETRY_INTERVAL_MS`) while online. It sets `flushNow` in the store for "Try sending now" buttons.
- When a queued field or bystander report goes through, it also calls `useRateAppStore.reportSent()`, so the Rate the app popup asks then ([[design-system]]).
- After a flush it invalidates query keys: `bystander-reports`; `reports`, `my-report`, `my-latest-report` (field); `my-assessments`, `assessment-setup` (assessments). It shows toasts for sent and failed counts.
- `useOfflineQueueStore`: `isOnline`, `pendingCount`, `isSyncing`, `lastAttemptAt`, `lastFieldSyncAt`, `flushNow`, setters. It starts with `isOnline: true`; the provider corrects it on mount.
- Callers that queue: `ErtReportForm` (`src/app/(ert)/report/_components/report-form.tsx`), `ReportDrawer` (`src/app/(admin)/reports/_components/report-drawer.tsx`), the bystander form (`src/app/(public)/bystander-report/bystander-report-form.tsx`), and `useSubmitAssessment` in `use-assessments.ts`.
- `use-assessments.ts` reads the checklist and form setup through `cachedFetch` (`SLOW_NETWORK_MS` 6 s) and gives a submit 20 s (`SUBMIT_TIMEOUT_MS`) before queueing it.
- ERT UI: `WaitingToSend` chip (`src/app/(ert)/_components/waiting-to-send.tsx`) and `useFieldQueue` (`src/app/(ert)/_lib/use-field-queue.ts`). The assessment hub retries a failed entry with `retryQueuedAssessment` then `flushNow()`.
- `InstallPrompt` hides for 14 days after dismissal (`localStorage` key `irs-install-prompt-dismissed-at`) and never shows in standalone mode.

## Rules and gotchas

- Icons (DRRM-041): the tab icon is `src/app/favicon.ico` (16, 32, 48) and `src/app/icon.png` (512), the iPhone home-screen icon `src/app/apple-icon.png` (180, the shield on white); Next.js links all three, so the metadata has no `icons`. `appleWebApp: { title: 'IRS', capable: true }`. `viewport.themeColor` is white in light mode and `#0c111d` in dark. Everything in `public/` is precached, so keep its images small: the campus logos and `irs-logo.png` are 512 px (about 2 MB in all, down from about 25 MB) and the background photos are re-encoded JPEGs.
- Queue only on no connection (`!navigator.onLine`) or a network-shaped error (`isNetworkError`: `TypeError`, or a message matching fetch/network/connection). Any other error is a real rejection and is shown to the user, not queued.
- `flushOne` stops at the first network error (the rest stay queued) and continues past a server rejection, which it marks `failed`. Failed entries are never auto-retried and are not counted by `count()`.
- Only the assessment queue has a way back from `failed` (`retryQueuedAssessment` = `markPending`). Field and bystander queues export no retry.
- Queued assessments only send for the signed-in account: the `shouldSend` filter compares `payload.evaluator_id` with `useAuthStore` profile id, so a shared phone keeps another member's entries waiting. Queued field reports do the same with `payload.user_id` (an entry without one is sent).
- The pending count should be `getAllQueuedCount()` (all three queues). `ReportDrawer` and the bystander form are the exceptions (see Essentials), so the count can be low until the provider's next flush refreshes it.
- Each queue replays one create payload. Keep new-report data bundled in that payload (casualties, missing persons, population counts nested in `createReport`).
- Editing an existing report is online-only; only creates are queued.
- New stores go in `STORES`; `onupgradeneeded` only creates missing stores, so raise `DB_VERSION` when adding one. `onversionchange` closes the old connection so another tab can upgrade.
- IndexedDB missing (private mode, old browser): `getAll`/`count` return empty and the queue is a no-op.
- `reloadOnOnline: false` on purpose: a reload would lose an in-progress form. The provider handles syncing.
- `/assessment` and `/home` navigations use the `ert-pages` cache (`NetworkFirst`, 5 s timeout, `ignoreSearch: true`, 30 days), so `?draft=` and `?view=` URLs open offline.
- Signed Supabase Storage URLs (path `/storage/v1/object/sign/`, report and bystander photos) are `NetworkOnly`, ahead of next-pwa's defaults, so the catch-all cross-origin `NetworkFirst` rule never stores photos in Cache Storage. Casualty photos are health information and admin PCs are shared.
- The service worker is off in `npm run dev`; test offline behaviour on a production build.
- Generated files (`public/sw.js`, `workbox-*.js`, `swe-worker-*.js`, `fallback-*.js`) are gitignored.
- The 8 MB server action body limit exists for bystander photos (up to 3, about 1 MB each after resizing). Vercel still refuses a body over 4.5 MB, so a field report caps its photos at `REPORT_PHOTO_BUDGET_BYTES` (3.5 MB).

## Decisions

- [[0003-webpack-build-for-pwa]]: `next-pwa` needs `next build --webpack`.
- [[0004-offline-queue-bundled-create]]: each queue replays one bundled create payload.
- [[0005-assessment-single-route]]: one `/assessment` route with query params so the service worker can cache it.
- [[0007-token-verified-actions]]: queued assessments are sent with the current access token and re-checked on the server.
