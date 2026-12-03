---
type: review
ticket: REV-2026-12-03
status: in-review
branch: docs/2026-12-03-knip-unused-code
modules:
  - '[[design-system]]'
  - '[[pillars-and-landing]]'
  - '[[dashboard]]'
  - '[[field-reports]]'
  - '[[bystander-reports]]'
  - '[[settings-lookups]]'
  - '[[offline-pwa]]'
  - '[[building-safety]]'
  - '[[assessments]]'
  - '[[auth]]'
tags: [plan, review]
---

# [REV-2026-12-03] Code Review & Audit: Unused code (knip), second pass

- **Review Date:** 2026-12-03
- **Target Branch / PR / Files:** `main` at `9cd47d9` (whole `src/`, `prisma/`, `scripts/` and configs)
- **Reviewer:** DevJom, with Claude Code
- **Status:** `[In Review]`: plan only, nothing fixed yet. Work is split into issues #149–#155, tracked in #148.
- **Overall Recommendation:** `[Comment / Advisory Only]`

---

## 1. Executive Summary

A local `npx knip` run listed 182 unused files, 203 unused exports and 70 unused exported types. That checkout was at `cad5048` (2026-11-09), 111 commits behind `main`, and it held an untracked Claude Code worktree at `.claude/worktrees/feat-assessment-general-location/`. Knip scanned the worktree as part of the project because `.gitignore` doesn't cover `.claude/worktrees/`. All 182 files, 186 of the exports and 56 of the types came from it: false alarms.

On a fresh checkout of `main` (`npm ci`, then `npx knip`, knip 6.50.0) knip reports **31 unused exports and 15 unused exported types**, and nothing else: no unused files, dependencies or binaries. Every finding was checked by hand, the same way as [[plan/review/2026-10-12-knip-unused-code|the October review]]: usages across `src/`, `prisma/`, `scripts/`, configs, barrels, CSS imports, the `*.test.ts` files, Next.js file conventions and dynamic imports, plus `git log -S` for when each export appeared or lost its callers.

| Class                            | Count | What to do                                                                                     |
| -------------------------------- | ----: | ---------------------------------------------------------------------------------------------- |
| Dead (no callers)                |     3 | Delete.                                                                                        |
| Barrel re-export nobody imports  |     4 | Drop the re-export, keep the component.                                                        |
| Used only in its own file        |    39 | Drop `export` (no behaviour change). Two are better used by their tests, one by a twin helper. |
| Kept on purpose                  |     0 | `src/components/ui/map.tsx` stays ignored in `knip.json`, as before.                           |
| Looks like an unfinished feature |     0 | The pillar chart components looked like one, but are rendered on every pillar page (§2.2).     |
| **Total on `main`**              |    46 |                                                                                                |

None of the 46 is a bug. The work is split into seven small issues, one PR each, so any one can be rolled back on its own. No decision is needed from the owner before they start.

Knip stays out of CI (owner decision). Run it by hand.

---

## 2. Findings and plan

Line numbers are from `main` at `9cd47d9`. "Own file" means the symbol is used, but only inside the file that exports it.

### 2.1 `.claude/worktrees/` isn't ignored → #149

| What                                                                                                                             | Class       | Evidence                                                                                                                                                                                                                           | Change                                     |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 182 files, 186 exports, 56 types and the "refine project files" hint under `.claude/worktrees/feat-assessment-general-location/` | False alarm | The folder is a full copy of the repo made by Claude Code, untracked and not in `.gitignore`. Knip honours `.gitignore`: with a probe file in `.claude/worktrees/x/src/`, knip listed it; after adding the ignore line, it didn't. | Add `/.claude/worktrees/` to `.gitignore`. |

Only `worktrees/` is ignored: `.claude/settings.json` is tracked. No `knip.json` change is needed. The same gap meant `git add -A` could commit a whole worktree.

### 2.2 Pillar page → #150

Files: `src/app/(pillars)/pillars/[pillar]/_components/shared.tsx` and `pillar-charts.tsx`.

| Symbol               | Where                   | Class    | Evidence                                                                                                                                                                                  | Change         |
| -------------------- | ----------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `TITLES`             | `shared.tsx:13`         | Dead     | Added in `06516c0` (DRRM-025, 2026-11-05) inside `pillar-metrics.tsx`, where it was used. The DRRM-027 rebuild (`8840e2a`, 2026-11-06) moved it to `shared.tsx` and dropped its last use. | Delete.        |
| `buildingCount`      | `shared.tsx:26`         | Dead     | Same history as `TITLES`.                                                                                                                                                                 | Delete.        |
| `compareHref`        | `shared.tsx:23`         | Own file | Used by `BuildingLink` (`:62`). `assessments/_components/buildings-tab.tsx:38` has its own, unrelated local `compareHref`.                                                                | Drop `export`. |
| `ScoreOverTimeChart` | `pillar-charts.tsx:26`  | Own file | Rendered by `TrendsSection` (`:317`, same file).                                                                                                                                          | Drop `export`. |
| `ScoreBandsChart`    | `pillar-charts.tsx:85`  | Own file | Same.                                                                                                                                                                                     | Drop `export`. |
| `ChangeChart`        | `pillar-charts.tsx:145` | Own file | Same.                                                                                                                                                                                     | Drop `export`. |
| `ActivityChart`      | `pillar-charts.tsx:247` | Own file | Same.                                                                                                                                                                                     | Drop `export`. |

The four charts are **not** an unfinished feature. They were built and wired in the same DRRM-027 commit (`8840e2a`, 2026-11-06): `[pillar]/page.tsx` → `PillarMetricsSection` → `ScoredViewSection` / `RecoveryViewSection` (`scored-view.tsx:37`, `recovery-view.tsx:150`) → `TrendsSection` → the four charts. Only the `export` keyword is extra.

### 2.3 `components/ui` barrel → #151

| Symbol     | Where                          | Class            | Evidence                                                                                              | Change       |
| ---------- | ------------------------------ | ---------------- | ----------------------------------------------------------------------------------------------------- | ------------ |
| `Button`   | `src/components/ui/index.ts:1` | Barrel re-export | Only caller, `components/auth/account-load-failed.tsx`, imports `../ui/button`.                       | Delete line. |
| `Loader`   | `index.ts:2`                   | Barrel re-export | 11 files import `@/components/ui/loader`.                                                             | Delete line. |
| `Skeleton` | `index.ts:5`                   | Barrel re-export | 8 files import `@/components/ui/skeleton`; `(admin)/_components/ui.tsx` re-exports it from that path. | Delete line. |
| `Spinner`  | `index.ts:6`                   | Barrel re-export | Only caller, `components/ds/photo-field.tsx`, imports `@/components/ui/spinner`.                      | Delete line. |

The lines date from the template (`6f98fa3`, 2026-03-19). The barrel's `Map*`, `useMap` and `Modal` lines are imported through it and stay. The October review removed the same kind of lines from the `auth` and `ds` barrels.

### 2.4 `src/lib/schemas.ts` → #152

| Symbol                         | Where            | Class    | Evidence                                                                                                                                                                                       | Change                                                                                                                |
| ------------------------------ | ---------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `reportSchema`                 | `schemas.ts:265` | Own file | Base of `reportCreateSchema` (`:289`), `reportEditSchema` (`:304`) and `type ReportFormData` (`:726`). `actions/reports` imported it until `c768517` (DRRM-051) moved `reportEditSchema` here. | Drop `export`.                                                                                                        |
| `bystanderMissingPersonSchema` | `schemas.ts:348` | Own file | Used by `bystanderCasualtySchema`, `bystanderReportSchema` (`:383`) and `type BystanderMissingPerson` (`:732`). Added in `431062a` (2026-10-11).                                               | Drop `export`.                                                                                                        |
| `bystanderCasualtySchema`      | `schemas.ts:357` | Own file | Used by `bystanderReportSchema` (`:384`) and `type BystanderCasualty` (`:733`).                                                                                                                | Drop `export`.                                                                                                        |
| `REPORT_LIST_MAX`              | `schemas.ts:226` | Own file | Caps lists at `:274`, `:279`, `:280`, `:313`, `:317`. `schemas.test.ts` repeats the cap as `100` / `101` (`:353`, `:358`, `:437`, `:441`, `:446`).                                             | Keep the export; use it in `schemas.test.ts` (`REPORT_LIST_MAX`, `REPORT_LIST_MAX + 1`), so the test follows the cap. |

None of these is an unused schema, despite how the knip line reads: only the `export` is unused. The derived types stay exported (the report form, the offline queue and the bystander form use them).

### 2.5 Admin pages → #153

| Symbol           | Where                                                                          | Class    | Evidence                                                                                                                       | Change                        |
| ---------------- | ------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| `orderMenuItems` | `src/app/(admin)/_components/header-menu.tsx:22`                               | Own file | Used at `:80`. Added in `98e13fb` (DRRM-033).                                                                                  | Drop `export`.                |
| `headcountOf`    | `src/app/(admin)/_lib/summary.ts:272`                                          | Own file | Used by `buildSummary` (`:440`). `summary/sections.tsx` used it until `73b1783` (DRRM-031, 2026-11-10).                        | Drop `export`.                |
| `ClusterRow`     | `summary.ts:56`                                                                | Own file | Field type in `Summary` (`:127`), and `:315`.                                                                                  | Drop `export`.                |
| `CasualtyRow`    | `summary.ts:79`                                                                | Own file | `:135`, `:347`.                                                                                                                | Drop `export`.                |
| `MissingRow`     | `summary.ts:92`                                                                | Own file | `:137`, `:364`.                                                                                                                | Drop `export`.                |
| `ChangeTone`     | `summary.ts:509`                                                               | Own file | `:516`–`:559`.                                                                                                                 | Drop `export`.                |
| `LOW_SCORE`      | `src/app/(admin)/assessments/_components/score-cell.tsx:8`                     | Own file | Used at `:21`. Added in `d928497` (DRRM-042).                                                                                  | Drop `export`.                |
| `campusHref`     | `src/app/(admin)/campus/_components/campus-card.tsx:22`                        | Own file | Used at `:92`. Builds the same URL as `campusPageHref` (`(admin)/_components/shell/nav.ts:34`). Added in `843f793` (DRRM-036). | Delete; use `campusPageHref`. |
| `RECOVERY_TEXT`  | `src/app/(admin)/dashboard/_components/building-safety/parts.tsx:34`           | Own file | Used at `:308`.                                                                                                                | Drop `export`.                |
| `BsKey`          | `src/app/(admin)/dashboard/_components/building-safety/building-safety.tsx:40` | Own file | `:52`, `:55`, `:105`, `:206`. The exported `Go` type uses it; that is fine with `noEmit`.                                      | Drop `export`.                |

### 2.6 `src/lib` helpers → #154

| Symbol                     | Where                       | Class    | Evidence                                                                                                                                                                                                                        | Change                                                                 |
| -------------------------- | --------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `getQueuedAssessmentCount` | `offline-queue.ts:259`      | Dead     | Added with the assessment queue in `f153a36` (2026-10-20) and never called. `getAllQueuedCount` (`:265`) counts assessments; the bystander and field-report count getters are used and stay.                                    | Delete.                                                                |
| `prefersDark`              | `theme.ts:21`               | Own file | Used by `applyTheme` (`:26`).                                                                                                                                                                                                   | Drop `export`.                                                         |
| `loadScoredItemMeta`       | `assessment-records.ts:152` | Own file | Used at `:357`.                                                                                                                                                                                                                 | Drop `export`.                                                         |
| `UP_EMAIL_DOMAIN`          | `google-provision.ts:5`     | Own file | Used at `:30`. Added in `e2c208a` (DRRM-045).                                                                                                                                                                                   | Drop `export`.                                                         |
| `COUNT_HIT_SQL`            | `rate-limit.ts:63`          | Own file | Used by `countHitInDatabase` (`:83`). Its JSDoc says it is exported so a test can run it against Postgres, but `rate-limit.test.ts` can't reach Postgres and only names it in a comment (`:29`). Added in `1e59197` (DRRM-049). | Drop `export`; replace that JSDoc sentence.                            |
| `countHitInDatabase`       | `rate-limit.ts:79`          | Own file | Default `countHit` of `withinRateLimit` (`:104`). Tests pass their own counter.                                                                                                                                                 | Drop `export`.                                                         |
| `SETTINGS_TABLES`          | `settings-access.ts:15`     | Own file | Used by `isSettingsTable`. Added in `5010537` (DRRM-047).                                                                                                                                                                       | Drop `export`.                                                         |
| `GLOBAL_SETTINGS_TABLES`   | `settings-access.ts:26`     | Own file | Used by `isGlobalSettingsTable`.                                                                                                                                                                                                | Drop `export`.                                                         |
| `SHARED_SETTINGS_TABLES`   | `settings-access.ts:32`     | Own file | Used by `isSharedSettingsTable`. Added in `4c23e28` (DRRM-047).                                                                                                                                                                 | Drop `export`.                                                         |
| `isSharedSettingsTable`    | `settings-access.ts:44`     | Own file | Used by `canWriteSetting` (`:62`). Its siblings `isSettingsTable` and `isGlobalSettingsTable` are used elsewhere and stay exported.                                                                                             | Drop `export`.                                                         |
| `EVENT_CLOSED`             | `report-caller.ts:37`       | Own file | Used at `:69`. `report-caller.test.ts:105` checks that the refusal has no retry, but not that it is this message. Added in `225dd06` (DRRM-046).                                                                                | Keep the export; assert `verdict.error === EVENT_CLOSED` in that test. |

### 2.7 `src/lib` types → #155

All are used only in their own file, mostly as the type of a field in another exported type. Drop `export` from each. Types only, so no runtime change; the app has `noEmit`, so a non-exported type inside an exported one is fine.

| Type                     | Where                         | Used at (same file)                         |
| ------------------------ | ----------------------------- | ------------------------------------------- |
| `AreaCode`               | `assessment-template.ts:25`   | `:54`, `:67`, `:74`                         |
| `ChecklistSectionData`   | `assessment-template.ts:62`   | `:75` (`ChecklistData.sections`)            |
| `TemplateAreaType`       | `assessment-template.ts:80`   | `:118`, `:238` (`EditableAreaType extends`) |
| `TemplateVersionSummary` | `assessment-template.ts:229`  | `:244`                                      |
| `ScoredItemMeta`         | `assessment-records.ts:30`    | `:43`, `:152`                               |
| `Pooled`                 | `building-safety.ts:57`       | `:69`, `:71`, `:90`                         |
| `QueuedSummary`          | `offline-queue.ts:36`         | `:48`, `:106`                               |
| `PillarOverviewRow`      | `pillar-metrics.ts:201`       | `:209`                                      |
| `PsgcProvince`           | `psgc.ts:18`                  | `:23`, `:66`, `:68`, `:111`                 |
| `CriticalAnswer`         | `structural-integrity.ts:334` | `:342`, `:439`, `:574`, `:589`              |

---

## 3. The earlier local run: what was stale

Its `src/` part was 17 exports and 14 types. **All 31 still show on `main`**, at moved line numbers, so none was stale.

`main` adds 15 that the local run didn't have, from the 111 commits since `cad5048`: `orderMenuItems`, `LOW_SCORE`, `campusHref`, `UP_EMAIL_DOMAIN`, `COUNT_HIT_SQL`, `countHitInDatabase`, `EVENT_CLOSED`, `REPORT_LIST_MAX`, the three `*_SETTINGS_TABLES` and `isSharedSettingsTable`, `CriticalAnswer` (new code), and `headcountOf` and `reportSchema` (existing code whose last outside caller went away in DRRM-031 and DRRM-051).

| Run                     | Findings | False alarms (worktree) | Stale | Real |
| ----------------------- | -------: | ----------------------: | ----: | ---: |
| Local, `cad5048`        |      455 |                     424 |     0 |   31 |
| Fresh `main`, `9cd47d9` |       46 |                       0 |     — |   46 |

---

## 4. Kept on purpose

- `src/components/ui/map.tsx` (vendored from mapcn): still ignored in `knip.json`, no change.
- Considered and not used: `"ignoreExportsUsedInFile": true` in `knip.json` would hide the 39 own-file findings in one line. The October review un-exported instead, and a small export surface tells the next reader what a module is for, so this plan does the same.

---

## 5. Verification (per issue)

Each PR closes its issue when:

- `npx knip` no longer lists that issue's findings. Knip loads `prisma.config.ts`, so set `DATABASE_URL` (in `.env`, or any dummy value). Without it knip prints an error and lists `prisma/schema.prisma` as unused.
- `npm run lint`, `npm run type-check`, `npm run test` and `npm run build` pass.

- [ ] #149 `.gitignore`: `.claude/worktrees/`
- [ ] #150 Pillar page
- [ ] #151 `components/ui` barrel
- [ ] #152 `schemas.ts`
- [ ] #153 Admin pages
- [ ] #154 `src/lib` helpers
- [ ] #155 `src/lib` types
- [ ] After the last one: `npx knip` reports nothing; set this plan to `done`.

## 6. Follow-ups (not knip findings)

- [ ] `RECOVERY_TEXT` (`{ in_place, missing, na }`) is defined four times: `dashboard/.../parts.tsx:34`, `assessments/_components/score-cell.tsx:31`, `(ert)/assessment/_components/assessment-print.tsx:198` and `score-summary.tsx:25`. One shared copy would do. Optional.
- [ ] `knip.json`'s `$schema` points at `knip@5`, and `npx knip` now runs 6.x. The config still loads; update the URL when someone next touches the file.
