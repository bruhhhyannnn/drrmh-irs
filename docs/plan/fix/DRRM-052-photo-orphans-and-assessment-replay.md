---
type: fix
ticket: DRRM-052
status: in-review
branch: fix/DRRM-052-photo-orphans-and-assessment-replay
modules:
  - '[[field-reports]]'
  - '[[assessments]]'
  - '[[offline-pwa]]'
  - '[[database]]'
tags: [plan, fix, security]
---

# [DRRM-052] Fix Plan: Orphaned report photos and the assessment replay check

- **Status:** `[In Review]`
- **Related Bugs / Audits:** GitHub #145, #146 (Claude Security review of `main` at `9cd47d9`)
- **Target Branch / PR:** `fix/DRRM-052-photo-orphans-and-assessment-replay` (PR #147)
- **Author:** DevJom

---

## 1. Objective & Scope

Two findings from a Claude Security review of `main` at `9cd47d9`. The patches were written by
that review and checked by a panel of agents, but no project test ran on them until this branch.

1. **#145: Edit report leaves uploaded photos in Storage.** `saveReportEdits` didn't check that
   the casualty ids in `report_casualties` were unique, or that none was also in
   `removed_casualty_ids`. Each copy of a saved id got its own photo allowance and uploaded its
   own files, but every copy wrote the same row, so only the last copy's paths were kept (and the
   row was deleted if the id was also removed). The other uploads were referenced by no row, and
   every cleanup reads paths from rows, so they stayed in the private `report-photos` bucket. An
   id sent in upper case was matched by Postgres but not by the photo lookup, which keyed on the
   lower-case id, so that casualty's saved photos were treated as none.
2. **#146: The assessment replay check ignores who sent it.** `createAssessment` returned
   `{ ok: true, id }` for any saved row with the same `client_ref`, whoever owned it, and the
   P2002 race fallback did the same. The phone takes that answer as "sent" and deletes its draft
   or queued entry. A member who submitted first under another member's `client_ref` (it is in
   the `?draft=<client_ref>` URL on a shared phone) made that member's real assessment vanish.
   `client_ref` was unique across all accounts, so the victim couldn't save it later either.

Not in this PR: F35 of the same review (sign-out keeping the React Query cache on a shared
phone). No fix for it passed review.

---

## 2. Technical Solution & Changes Required

### 2.1 Backend / Server Actions

- [x] [`src/lib/report-photo-edits.ts`](../../../src/lib/report-photo-edits.ts):
      `canonicalCasualtyEdits(casualties, removedIds)` lower-cases every casualty id and returns
      null when one casualty is sent twice, or is both kept and removed. New casualties (no id)
      and an id removed twice are not a clash.
- [x] [`src/actions/reports/index.ts`](../../../src/actions/reports/index.ts): `saveReportEdits`
      runs it right after the schema check, before any upload or write. A clash answers
      `{ ok: false, error, retry: false }` ("This edit lists a casualty more than once. Reload
      the report and try again."). Every lookup and write after that uses the lower-cased ids.
      Edit report's own form never sends a clash, so for it nothing changes.
- [x] [`src/actions/assessments/index.ts`](../../../src/actions/assessments/index.ts):
      `findByClientRef(evaluatorId, clientRef)` looks a replay up by
      `(evaluator_id, client_ref)`, at the first check and in the unique-violation fallback. The
      evaluator is the verified caller (`requireProfile`), never the payload.

### 2.2 Database / Prisma

- [x] `prisma/schema.prisma`: `Assessment.client_ref` loses `@unique`; the model gets
      `@@unique([evaluator_id, client_ref], map: "uq_assessments_evaluator_client_ref")`.
- [x] `prisma/manual/DRRM-052-assessment-client-ref-per-evaluator.sql`: adds
      `uq_assessments_evaluator_client_ref`, then drops the unique key on `client_ref` alone,
      found by what it indexes (constraint or plain unique index). Idempotent; rollback in the
      file. Existing rows already satisfy the new key.

### 2.3 Docs

- [x] `README.md` (ER diagram), [[assessments]], [[database]] (and its list of manual
      scripts), [[offline-pwa]], [[field-reports]], [[changelog]], [[00-index]].

---

## 3. Verification

- [x] `npm run lint` (0 errors), `npm run type-check`, `npm run test` (367 pass; 3 new:
      ids lower-cased, a casualty sent twice or kept and removed refuses the edit, new
      casualties and an id removed twice are not a clash), `npm run build`.
- [x] CI on the PR.
- [ ] Apply `DRRM-052-assessment-client-ref-per-evaluator.sql` on staging, then production
      (Supabase SQL editor). The code can deploy before or after it. Until it runs, a member
      whose `client_ref` another account already used gets an error, and the draft stays on the
      phone, instead of a save.
- [ ] Manual, once a development database is reachable again (the old one stopped resolving on
      2026-12-01): edit a report with casualty photos (keep, remove, add) and submit an
      assessment online and through the offline queue.
