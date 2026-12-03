---
type: reference
tags: [changelog]
---

# Changelog

What changed, newest first, grouped by ticket. Built from the git history up to `6072713` (2026-11-08). The only tag is `v0.0.1`, so entries are grouped by ticket, not by release. When a ticket merges, add an entry here and set its plan to `done`.

**Related:** [[00-index]] · [[conventions]]

## DRRM-052 Orphaned report photos and the assessment replay check: 2026-12-03 (branch `fix/DRRM-052-photo-orphans-and-assessment-replay`)

Plan: [[plan/fix/DRRM-052-photo-orphans-and-assessment-replay]] · [[field-reports]] · [[assessments]] · [[database]] · GitHub #145, #146

- Edit report refuses an edit that names one casualty twice, or both keeps and removes it, before anything is uploaded, and reads casualty ids in lower case. Before, the extra copies' photos were uploaded but saved on no row, so they stayed in Storage for good (#145).
- An assessment counts as already sent only when the caller's own assessment has that `client_ref`. Before, another member who used the same `client_ref` first made the real one look sent, and the phone deleted it (#146).
- Needs `prisma/manual/DRRM-052-assessment-client-ref-per-evaluator.sql`: `client_ref` is unique per evaluator instead of across all accounts. Until it runs, a member whose `client_ref` another account already used gets an error (the draft stays on the phone) instead of a save.

## DRRM-051 Follow-ups after the security batch: 2026-11-25 (branch `fix/DRRM-051-post-hardening-follow-ups`)

Plan: [[plan/fix/DRRM-051-post-hardening-follow-ups]] · [[bystander-reports]] · [[settings-lookups]] · [[database]] · [[conventions]]

- Zod 4.6.7 and @hookform/resolvers 5. A report with a huge list (the public bystander form takes 8 MB) is refused at its cap at once; zod 3 checked every entry first, which could use close to 1 GB of memory (GHSA-mrhx-c7xc-m3w5).
- Edit report caps its casualties and `removed_casualty_ids` at 100 too (`REPORT_LIST_MAX`), so an oversized edit is refused at the cap like a new report.
- Renaming a turned-off Settings row, campus or headcount field leaves it off. With zod 4's defaults it would have come back on, so edits use `partialEdit`.
- Ids are checked as loosely as before, and the forms keep their messages.
- Needs `prisma/manual/DRRM-051-drop-covered-indexes.sql` (after DRRM-048's file): drops four single-column indexes that a wider index already covers, so report and bystander writes do a little less work.
- CI runs the unit tests, on Node 22.
- The plans index lists DRRM-029 to DRRM-050 as done.

## DRRM-050 Close out #101: mass assignment on user and report writes: 2026-11-23 (branch `fix/DRRM-050-mass-assignment-closeout`)

Plan: [[plan/fix/DRRM-050-mass-assignment-closeout]] · [[users]] · [[field-reports]] · [[settings-lookups]] · GitHub #101

- Edit user no longer takes an email: the email is set when the account is made, and Edit user shows it read-only. The server refuses it (`userUpdateInputSchema` is strict without it).
- A unit typed under "Other (please specify)" on a report is added inside the report's transaction, so a report that isn't saved leaves no unit behind. A unit typed at the same moment as another member's report still saves.
- Tests cover the report payload: nested casualties and missing persons keep only their own fields, a non-array or over-100 list is refused, a typed unit name is trimmed and capped.

## DRRM-049 Hardening: inactive accounts, rate limit, headers, dependencies: 2026-11-20 (branch `fix/DRRM-049-hardening`)

Plan: [[plan/fix/DRRM-049-hardening]] · [[auth]] · [[users]] · [[bystander-reports]] · [[offline-pwa]] · GitHub #104

- A turned-off account can't keep using the app from a saved profile: the pages show "Account turned off", and its sign-in is banned until an admin turns it back on. Role and campus changes reach the user without signing out.
- The public bystander form takes at most 30 reports per network per 10 minutes; a report over the limit stays on the phone and sends later. Needs `prisma/manual/DRRM-049-rate-limits.sql` to count across server copies.
- Every response carries security headers, plus a report-only content security policy.
- Next.js 16.4.6, Prisma 7.10.1 and patched transitive packages (`npm audit` 27 → 8 findings).
- Review fixes: the Users page shows when the sign-in ban could not be set or lifted; a banned account's token shows "Account turned off" instead of "could not be found"; the rate limit's counter is injectable and covered by tests.

## DRRM-048 Database: RLS, indexes, races: 2026-11-20 (branch `fix/DRRM-048-db-concurrency-performance`)

Plan: [[plan/fix/DRRM-048-db-concurrency-performance]] · [[database]] · [[assessments]] · [[checklist-editor]] · GitHub #108, #109

- Needs `prisma/manual/DRRM-048-rls-indexes-lookups.sql`: every table is closed to the browser's key on the REST API, the lists get their indexes, and unit and position names become unique regardless of case.
- Two assessments of one building submitted at once no longer fail, and a late offline one doesn't overwrite the building's newer profile.
- Typing the same new unit or position at the same moment no longer fails a save.
- Checklist sections, questions and area types get distinct places when added at once, and re-numbering is one statement. Editing or reordering a checklist that a publish has just made read-only is refused instead of going through.
- Each running copy of the app holds at most 5 database connections.
- Covered by unit tests: the lookup-name retry, the newest-assessment rule and the reorder rule (`npm run test`).

## DRRM-047 Caller checks on the older actions: 2026-11-20 (branch `fix/DRRM-047-legacy-action-caller-checks`)

Plan: [[plan/fix/DRRM-047-legacy-action-caller-checks]] · [[events]] · [[bystander-reports]] · [[campus-scoping]] · [[settings-lookups]] · [[dashboard]] · GitHub #102, #103

- Events, bystander reports, campuses, headcount fields, the dashboard and Settings check who is asking on the server, and only show or change what the admin's campus covers.
- Their payloads are strict allowlists, so nothing can ride along into other tables, and who created or completed an event comes from the signed-in admin.
- Deleting a bystander report also deletes its photos.
- Campuses are changed by Super Admins only. Administrators still add, edit and delete positions, casualty and damage conditions.
- A headcount field is renamed by an Administrator only while no other campus uses it, and no other campus's report carries a headcount for it; otherwise a Super Admin does it.
- The Bystander reports list shows the newest 500 and says so when there are more.

## DRRM-046 Field report rules on the server: 2026-11-20 (branch `fix/DRRM-046-field-report-rules`)

Plan: [[plan/fix/DRRM-046-field-report-rules]] · [[field-reports]] · [[events]] · GitHub #87, #101, #108, #111

- A field report is checked on the server: only its own fields are saved, the event must be ongoing and on your campus, the cluster on that campus and the unit in that cluster, and one report per member per event. A report queued offline before the event ended still sends.
- Members can't change a report once its event has ended; admins still can.
- The Reports list and the "My report" reads check who is asking; the list follows the admin's campus.
- A stray control character in a name or unit no longer breaks the NSED export.

## DRRM-045 Sign-in and account hardening: 2026-11-20 (branch `fix/DRRM-045-auth-accounts-hardening`)

Plan: [[plan/fix/DRRM-045-auth-accounts-hardening]] · [[auth]] · [[users]] · GitHub #100, #101, #86, #110, #85

- Google sign-in reads who you are from your verified session only. An existing account can no longer be taken over by re-linking it, and a non-UP Google account can't get a profile.
- Profile setup, Add user and Edit user accept only their own fields, check that the cluster is on the campus and the unit in the cluster, and profile setup works once, for campus ERT accounts only.
- Admins can't turn off or delete their own account, and the Users page shows the server's reason when a save is refused.
- `?from=` after sign-in can't be bent into a link to another site with a tab or newline.

## DRRM-043 Campus backdrop cut off on wide screens: 2026-11-12 (branch `fix/DRRM-043-campus-backdrop-clipping`)

Plan: [[plan/fix/DRRM-043-campus-backdrop-clipping]] · [[events]] · [[campus-scoping]]

- The faded campus logo behind the campus page and event details spans the whole content column, so on screens wider than 1280 px it runs off the window edge instead of ending in a hard line.

## DRRM-042 Bystander reports and Assessments polish: 2026-11-12 (branch `feat/DRRM-042-bystander-assessments-polish`)

Plan: [[plan/feature/DRRM-042-bystander-assessments-polish]] · [[bystander-reports]] · [[assessment-admin]]

- Bystander reports: the row opens the report; unopened reports get a red dot and a red age until someone opens them; campus logos and a photo count. Needs `prisma/manual/DRRM-042-bystander-seen.sql`; until it runs, no report shows as unopened.
- Assessments: quick filters (Needs follow-up, Not yet assessed, Not assessed in 6 months), scores under 60% in red, and the row opens the building.

## DRRM-041 Favicon and app icons: 2026-11-12 (branch `feat/DRRM-041-favicon-app-icons`)

Plan: [[plan/feature/DRRM-041-favicon-app-icons]] · [[offline-pwa]]

- A proper favicon (16 to 48 px) instead of the 1.45 MB logo, an iPhone home-screen icon on white, and a maskable Android icon on maroon.
- The installed app opens at sign-in (which sends you on), its title bar follows light and dark mode instead of black, and the manifest gains an id, scope and description.
- The campus logos are 512 px now, so phones precache about 2 MB of them instead of about 25 MB.

## DRRM-040 Settings: Used by: 2026-11-12 (branch `feat/DRRM-040-settings-used-by`)

Plan: [[plan/feature/DRRM-040-settings-used-by]] · [[settings-lookups]]

- Clusters, Units and Positions show what uses each row (users, units, reports, buildings), or Unused. Filter All / In use / Unused, sort by Used by, and a note says how many are unused and safe to delete.

## DRRM-039 Google profile photos: 2026-11-12 (branch `feat/DRRM-039-google-profile-photos`)

Plan: [[plan/feature/DRRM-039-google-profile-photos]] · [[users]] · [[auth]]

- Members who sign in with Google show their Google profile photo on Users, beside Reported by on Reports and in the account button, instead of initials. Initials stay for everyone else and when a photo fails to load.
- The photo is taken from the verified sign-in at every sign-in, loads from Google, is never cached by the app, and anyone can turn it off in My profile (Show my Google photo). The data privacy notice says so.
- Needs `prisma/manual/DRRM-039-avatar-url.sql`; until it runs, initials show. Confirm with the UP Manila Data Protection Officer before release.

## DRRM-038 Dashboard: Needs attention and the campuses: 2026-11-12 (branch `feat/DRRM-038-dashboard-needs-attention`)

Plan: [[plan/feature/DRRM-038-dashboard-needs-attention]] · [[dashboard]]

- The dashboard greets you by name and leads with Needs attention: bystander reports to review (with the oldest's age), each live drill with its clusters reported, buildings that need structural follow-up and campuses without population fields, each a link.
- Then the campuses with events, each with its latest event and quick exports (an administrator sees their campus), then the four counts with short sub-lines; the charts, Building safety and the calendar follow unchanged.

## DRRM-037 Campus-first navigation: 2026-11-12 (branch `feat/DRRM-037-campus-first-navigation`)

Plan: [[plan/feature/DRRM-037-campus-first-navigation]] · [[routes]] · [[pillars-and-landing]]

- The sidebar leads with the campuses: each campus with events (with its logo and a Live dot during an event) opens its campus page, then All campuses. Records and Manage follow; the DRRM pillars are gone from the nav (their pages still open by link). The tablet rail shows the campus logos too.
- Administrators see only their own campus there, and can now open their campus page (read-only: no Edit or Delete).
- Phone tabs: Home, Campuses (Campus for administrators), Events, Bystander, More; Reports is on the More page under Records.

## DRRM-036 Campus page as the hub, logo upload: 2026-11-12 (branch `feat/DRRM-036-campus-page-hub-logo-upload`)

Plan: [[plan/feature/DRRM-036-campus-page-hub-logo-upload]] · [[campus-scoping]] · [[database]]

- Campus list: campuses with events first (most events first), then set up, then not set up yet, each with a heading and count; bigger logos and cards of equal height; each card shows the campus's latest event with Export PDF and NSED report right on it (Open event while it is ongoing).
- Add and Edit campus take a logo (PNG, JPG or SVG, scaled to 512 × 512 in the browser); it shows everywhere the campus logo does. Needs `prisma/manual/DRRM-036-campus-logo.sql` (a column and a public `campus-logos` bucket); until it runs, logos fall back to the built-in ones.
- Campus page: a 96 px logo with the campus faded behind the page, a row of counts that open Events, Users, Clusters, Units and Population fields filtered to the campus, and the picked event's actions (Complete event, Export PDF, Export NSED report, Open event details).

## DRRM-035 Campus logos in Events and Reports, NSED in the row, campus backdrop: 2026-11-12 (branch `feat/DRRM-035-campus-logos-events-reports`)

Plan: [[plan/feature/DRRM-035-campus-logos-events-reports]] · [[events]] · [[field-reports]] · [[design-system]]

- Events: the Campus column and the phone cards show the campus logo; completed UP Manila, PGH and UP Diliman events export the NSED report from their row; on phone, Edit and Delete moved under ⋯.
- Event details: a bigger campus logo beside the title, and the logo faded behind the top of the page.
- Reports: the Event column shows the campus logo, the event and the campus; the whole row (and the phone card) opens the report.

## DRRM-034 The completed note minimizes: 2026-11-12 (branch `feat/DRRM-034-page-header-menu-completed-note`)

Plan: [[plan/feature/DRRM-034-page-header-menu-completed-note]] · [[events]]

- On a completed event, the "Completed on … by …" note minimizes into the status chip (Completed, with a lock and a chevron), which opens it again. The first visit shows it open and minimizes it after 8 seconds (hover or focus pauses it; Keep open stops it); later visits start minimized unless you kept it open. Remembered per event in this browser. Event details and the campus page.
- The ⋯ menu half of this plan shipped earlier, in the PageHeader ⋯ menu work (PR #112).

## DRRM-033 Visible hover, whole-row click, one Checkbox, casualties column fix: 2026-11-12 (branch `feat/DRRM-033-ui-polish-hover-checkbox`)

Plan: [[plan/feature/DRRM-033-ui-polish-hover-checkbox]] · [[design-system]] · [[events]]

- Hovers are visible everywhere: new `hover` and `hover-strong` colours replace the near-invisible gray-50 on rows, menus, nav, icon buttons, outline and primary buttons, links, tabs and clickable cards.
- On Events, the whole row (and the phone card) opens the event; the View button is gone. Rows show a maroon edge on hover.
- One design-system `Checkbox` replaces the browser's checkboxes in off-campus setup and Building safety's Show pillars; the square the dialogs draw moved into the design system.
- Fix: on event details, a long casualty condition no longer overlaps What happened; the chip wraps.

## DRRM-034 Photos in the admin Add / Edit report drawer: 2026-11-11 (branch `feat/DRRM-034-admin-report-photos`)

Plan: [[plan/feature/DRRM-034-admin-report-photos]] · [[field-reports]]

- Admins can attach photos of the structural damage and of each casualty's injury when adding or editing a report, as ERT members do. Edit shows the saved photos with remove buttons and deletes a removed one only when the report saves. The casualty and missing persons drawers have an Edit button per person.

## DRRM-033 PageHeader ⋯ menu: 2026-11-11 (branch `feat/DRRM-033-page-header-menu`)

Plan: [[plan/feature/DRRM-033-page-header-menu]] · [[design-system]] · [[events]]

- Page headers keep the often-used actions as buttons (exports, Add …, Complete event) and put Edit, Delete and other rare ones behind a ⋯ More actions button: a dropdown on tablet and web, a bottom sheet on phone. Event details, campus details, Assessments, assessment details and the checklist editor use it. Event details shows the campus logo beside the title, and Population fields in the campus ⋯ opens Settings on that campus.

## DRRM-032 NSED report for PGH and UP Diliman: 2026-11-10 (branch `feat/DRRM-032-nsed-report-pgh-diliman`)

Plan: [[plan/feature/DRRM-032-nsed-report-pgh-diliman]] · [[events]]

- PGH events can export the NSED report too, on the UP Manila office's template.
- UP Diliman events export UPRI's NSED report: the drill date, the counts in the executive summary and a table of the clusters and units that reported (with a header row, a Missing column, cluster totals and a grand total), including missing persons, are filled in; the signatories, observations, comparison with the last quarter and screenshots are yellow blanks for UPRI.

## DRRM-031 Headcount by category chart on the event summary: 2026-11-10 (branch `feat/DRRM-031-headcount-by-unit-chart`)

Plan: [[plan/feature/DRRM-031-headcount-by-unit-chart]] · [[events]]

- The Headcount card on event details and campus details shows the NSED report's chart: a stacked bar per unit by category, then missing persons and casualties, with each bar's total, grouped by cluster. The legend gives each category's total. It replaces the per-field bars and the cluster picker; the cluster drill-down narrows it.

## DRRM-030 Timeline of reports on the event summary: 2026-11-09 (branch `feat/DRRM-030-event-report-timeline`)

Plan: [[plan/feature/DRRM-030-event-report-timeline]] · [[events]]

- Event details and campus details show a Timeline of reports card: who reported, from which college or building, and when, first report first, the same rows as the NSED report's timeline. It follows the cluster drill-down.

## DRRM-028 NSED report v2: 2026-11-09 (branch `feat/DRRM-028-nsed-report-v2`)

Plan: [[plan/feature/DRRM-028-nsed-report-v2]] · [[events]]

- The NSED report follows the office's official report: an Executive Summary heading with a blank to write it, an observers' comments table, a Structural damage column in the headcount summary, breakdown tables with a row per unit and a column per personnel category (then Missing and Casualty, with a Total row), and the comparison of what reached the Incident Commander with what was sent through the IRS.
- The headcount by category is a native Word chart: stacked bars per unit, a colour per category, the total at each bar's end.
- Names in the notes are written with a capital first letter, the timeline's College/Building and Time are centred, and table text is 12 pt.

## DRRM-027 Pillar page redesign: 2026-11-06 (PR #96, merged 2026-11-08)

Plan: [[plan/feature/DRRM-027-pillar-page-redesign]] · [[pillars-and-landing]]

- Redesigns the DRRM pillar pages (`/pillars/<slug>`) with a single view at a time (Campus vs Off-campus in `?view=`) and a Super Admin campus picker (writing `useCampusScopeStore`).
- Sections structured in decision order: 1. How are we doing (pooled score tile with change pts, buildings assessed, need follow-up, answered N/A rate), 2. What to fix first (full-width failing checklist items with building drill-down), 3. Buildings to visit (lowest scores with follow-up tags and dates), 4. Where it's weakest (places table with change).
- Adds five focused charts: quarterly score trend (Chart A, Campus vs Off-campus), score bands (Chart B, with building drill-down and no-score count), better/same/worse change bar (Chart C, with drill-down), section scores as bars (Chart D, lowest first), and monthly activity with overdue building tracking (Chart E).
- Dedicated view for Rehabilitation and Recovery with continuity plan counts, plan change tracking, missing plan building list, and quarterly adoption trend.

## DRRM-026 Off-campus accounts: 2026-11-06 (PR #95, merged 2026-11-08)

Plan: [[plan/feature/DRRM-026-off-campus-accounts]]

- A Super Admin makes off-campus ERT accounts with an email and password ([[users]]). They set up their own name, address, organization and position, with a data privacy consent ([[auth]]), and have no Report tool.
- Their assessments are always off campus and belong to no campus, so only Super Admins see them ([[assessments]], [[campus-scoping]]). Schema in `prisma/manual/DRRM-026-off-campus-accounts.sql` ([[database]]).

## DRRM-025 Off-campus building assessments: 2026-11-05 (PR #94, merged 2026-11-08)

Plan: [[plan/feature/DRRM-025-off-campus-assessment]]

- **ERT form** ([[assessments]], [[offline-pwa]]): an On campus / Off campus choice on the Details step, PSGC location dropdowns that work offline, and an optional map pin. Schema in `prisma/manual/DRRM-025-off-campus-buildings.sql` ([[0010-off-campus-buildings]]).
- **Admins** ([[building-safety]], [[assessment-admin]]): a Campuses | Off-campus switch on the dashboard with a drill-down by location, and a category filter on the Assessments tabs. Off-campus results never count toward a campus score.
- **Pillar pages** ([[pillars-and-landing]]): the placeholders become each pillar's results, Campus beside Off-campus, including the N/A rate, and `/pillars` is a new overview.

## DRRM-024 Event cluster and unit drill-down: 2026-11-05 (PR #93)

[[plan/feature/DRRM-024-event-cluster-drilldown]] · [[events]]

- Clicking a cluster or unit on an event's summary narrows the whole page to it, with its own link. Each cluster lists its units with no report yet, and a unit's page lists its reports, read-only once the event is completed.

## DRRM-023 Report 500s, sign-in loader, role routing: 2026-11-04 (PR #92)

Plans: [[plan/fix/DRRM-023-report-500-and-role-routing]] · [[plan/bugs/DRRM-023-report-500-and-role-routing]] · [[auth]] · [[routes]] · [[field-reports]]

- Status reports save on production again, every sign-in ends in a page or an error with a way out, and non-admins no longer mount admin pages.

## DRRM-022 Photos on field reports: 2026-11-03 (PRs #89, #90)

Plans: [[plan/feature/DRRM-022-report-photos]] · [[plan/review/2026-10-29-pr-89-report-photos]] · [[field-reports]] · [[database]]

- Field reports take up to 3 photos of each casualty's injury and 3 of the structural damage, kept in the private `report-photos` Storage bucket and shown to admins only. Schema in `prisma/manual/DRRM-022-report-photos.sql`.
- The review of PR #89 fixed its findings and added caller checks to the remaining report actions.

## DRRM-021 Landing: turning campus, partners: 2026-10-29 (PR #88)

[[plan/feature/DRRM-021-landing-partners]] · [[pillars-and-landing]]

- The hero turns through the campuses, and the partners bar credits the UP Resilience Institute and the NOAH Center.

## DRRM-020 Type your own cluster: 2026-10-28 (PR #83)

[[plan/feature/DRRM-020-profile-custom-cluster]] · [[auth]]

- ERT members who can't find their cluster in profile setup type it under "Other (please specify)", like unit and position.

## DRRM-019 Export NSED report: 2026-10-28 (PR #81)

[[plan/feature/DRRM-019-nsed-report]] · [[events]]

- Completed UP Manila events export the office's quarterly NSED report as a Word file, filled from the reports in the office's template.

## DRRM-018 Design review fixes: 2026-10-28 (PR #80)

[[plan/feature/DRRM-018-design-review-fixes]] · [[design-system]]

- Fixes from the October 26 design review: a custom Select, placeholders, Unit optional where clusters have none, a readable error when Delete user fails, Campus, Users and Settings reachable on phones, and the Events row download opens the event report PDF (the Excel export and `exceljs` were removed).

## DRRM-017 Slim CLAUDE.md into the vault: 2026-10-26 (PR #76)

[[plan/feature/DRRM-017-slim-claude-md]]

- `CLAUDE.md` keeps the rules every task needs; the area detail moved into the `docs/` module notes.

## DRRM-015 MATATAG building assessment: 2026-10-20 → 2026-10-21 (merged through `dev` in PR #82, 2026-10-28)

Plans: [[plan/feature/DRRM-015-assessment-form]] · [[plan/feature/DRRM-015-phase-1-plan]] · [[plan/feature/DRRM-015-phase-2-plan]] · [[plan/feature/DRRM-015-assessment-print]]

- **Phase 1, ERT form** ([[assessments]], [[offline-pwa]]): MATATAG schema (`prisma/manual/DRRM-015-assessment.sql`) and seed, scoring by area and floors, token-checked actions ([[0007-token-verified-actions]]), offline drafts, cache and queue, the `/home` chooser and Report | Assessment switch, checklist language, the stepper with pre-screen and section index, review and submit, a one-question-at-a-time flashcard flow on phones, question search, and printing on A4 ([[print]]).
- **Phase 2, admins** ([[assessment-admin]], [[building-safety]], [[campus-scoping]]): admin scope check, `/assessments` list, details, print and delete, buildings on Settings, the building safety rollup on the dashboard (Campus → Cluster → Unit → Building) with history, compare and hand-built charts ([[0008-hand-built-charts]]).
- **Phase 3, checklist editor** ([[checklist-editor]]): a Super Admin edits wording in place and makes structural changes through a draft version ([[0006-versioned-checklist-template]]). Adds the Compare tab on `/assessments`.
- **Performance and polish:** batched draft-version cloning, query, index and caching work, 10-row pagination on the buildings, assessments and settings tables, a two-line building picker in Compare.

## DRRM-014 DRRM pillars: 2026-10-13 (PR #74)

[[plan/feature/DRRM-014-drrm-pillars]] · [[pillars-and-landing]]

- Placeholder pages for the four DRRM pillars, opened from the admin sidebar in a new tab.

## DRRM-013 UI polish: 2026-10-12 → 2026-10-13 (PR #73)

[[plan/feature/DRRM-013-ui-polish]] · [[design-system]]

- Light and dark mode (theme tokens, per-device choice), larger admin, ERT and bystander text, skeleton loading states, Spinner / Loader / Skeleton split, a redesigned PWA install card, the event report's casualties donut, landing hero fits the screen.
- maplibre-gl 6 upgrade for the DOM.sanitize XSS advisory.

## Knip cleanup: 2026-10-12

[[plan/review/2026-10-12-knip-unused-code]]

- Removed unused files, hooks, server actions, exports and packages.

## DRRM-007 → DRRM-012 redesign: 2026-10-09 → 2026-10-12

- **DRRM-007 Landing page v2** ([[plan/feature/DRRM-007-landing-page-v2]], [[pillars-and-landing]]): landing page rebuilt from the v2 design, unused `getLandingData` removed.
- **DRRM-008 Bystander report v2** ([[plan/feature/DRRM-008-bystander-report-v2]], [[bystander-reports]]): form rebuilt; stores contact number, damage photos and headcount (first manual SQL file, [[0002-manual-sql-schema-changes]]); admin details show campus, headcount, photos and contact.
- **DRRM-009 Auth pages v2** ([[plan/feature/DRRM-009-auth-pages-v2]], [[auth]]): sign-in, password reset and profile setup rebuilt; shared controls moved to `src/components/ds`.
- **DRRM-010 ERT report v2** ([[plan/feature/DRRM-010-ert-report-v2]], [[field-reports]]): `/report` status report rebuilt; shared people and privacy drawers.
- **DRRM-011 Super admin v2** ([[plan/feature/DRRM-011-super-admin-v2]]): new admin shell, shared table, drawer and dialog kit, dashboard and campus pages, events with complete-event and multi-campus add, the printable event report ([[print]]), reports, bystander reports and users rebuilt, settings on one tabbed page with field reordering ([[0009-table-driven-settings]]), record who completed an event.
- **DRRM-012 Admin v2** ([[plan/feature/DRRM-012-admin-v2]], [[campus-scoping]]): Administrators locked to their own campus.

## Docs and config: 2026-09-25 (PR #71)

- README rewritten with sequence diagrams, CLAUDE.md build and offline notes, simpler lint-staged config.

## Table redesign and September features: 2026-09-06 → 2026-09-15 (PRs #51–#64, #56)

- **Table redesign** ([[plan/feature/2026-09-09-table-redesign]], [[design-system]]): hybrid row actions, date-time cells, pagination.
- **Event summary with dynamic clusters** (PR #62, [[events]]): one summary per campus, clusters loaded from the DB.
- **PWA and offline** (PR #58, [[offline-pwa]]): install prompt, offline queues for field and bystander reports, `/~offline` page, `next build --webpack` ([[0003-webpack-build-for-pwa]], [[0004-offline-queue-bundled-create]]).
- **Population categories** (PR #54, [[field-reports]], [[settings-lookups]]): per-campus population fields and report population counts.
- **Auth session recovery** (PRs #49, #57, [[plan/fix/DRRM-001-auth-session-recovery]], [[auth]]): Google OAuth linking, stale profile cache, infinite spinner.
- **Report form required fields** (PR #59), settings enhancements (PR #53), sidebar and header polish (PR #55), UI component polish (PR #52), data privacy notice (PR #51).
- **Docs workflow** (PR #50, 2026-09-08): `docs/plan/` with templates and the dev branch audit ([[plan/review/2026-09-08-dev-branch-audit]]). Fix plans DRRM-002 → DRRM-006 written from it.
- maplibre-gl 5 → 6, dependency audit fixes.

## March → August 2026: first build (PRs #2–#48)

- 2026-03-18: initial commit.
- March → July: the first admin dashboard, events, field reports, bystander reports, users, campus and settings pages, built by several contributors in parallel branches (about 240 commits).
- 2026-08-07: first PWA version (manifest, next-pwa).
- 2026-08-10: `CLAUDE.md` added.
