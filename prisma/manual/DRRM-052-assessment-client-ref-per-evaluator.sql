-- ─────────────────────────────────────────────────────────────────────────────
-- DRRM-052 · Assessments: client_ref unique per evaluator, not across every account
-- Plan: docs/plan/fix/DRRM-052-photo-orphans-and-assessment-replay.md · GitHub #146
--
-- client_ref is the id the phone gives a draft, so a replay of a submit that already landed
-- isn't inserted twice. It was unique across all accounts: a member who learned another
-- member's client_ref (it is in the `?draft=<client_ref>` URL on a shared phone) could submit
-- an assessment of their own under it first, and the owner's draft could then never be saved,
-- because reopening or retrying it keeps the same client_ref. createAssessment now looks a
-- replay up by (evaluator_id, client_ref); this file makes that pair the unique key in place
-- of client_ref alone:
--   1. adds uq_assessments_evaluator_client_ref on (evaluator_id, client_ref)
--   2. drops the unique key on client_ref alone (assessments_client_ref_key), found by what it
--      indexes, not by name, whether it was made as a constraint or as a plain unique index
-- Existing rows already satisfy the new key: client_ref was unique on its own.
--
-- HOW TO APPLY: run this whole file in the Supabase SQL editor (or `db execute` over the
-- direct connection, see docs/modules/database.md) on staging and production. The code can
-- deploy before or after it. Until it runs, an assessment whose client_ref another account
-- already used is refused with an error and stays on the phone instead of being saved; once
-- it runs, it saves. It is idempotent: safe to re-run. Each step takes a short lock on
-- assessments; the table is small.
--
-- BEFORE / AFTER (read-only): the indexes on assessments. After, there is a unique index on
-- (evaluator_id, client_ref) and none on client_ref alone.
--
--   SELECT indexname, indexdef FROM pg_indexes
--   WHERE schemaname = 'public' AND tablename = 'assessments'
--   ORDER BY indexname;
--
-- Do NOT apply it with `prisma db push` / `prisma migrate` (see CLAUDE.md).
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- 1. The new key first, so replays are never without one.
CREATE UNIQUE INDEX IF NOT EXISTS uq_assessments_evaluator_client_ref
  ON public.assessments (evaluator_id, client_ref);

-- 2. The old key on client_ref alone.
DO $$
DECLARE
  old record;
BEGIN
  FOR old IN
    SELECT i.indexrelid::regclass::text AS index_name, con.conname::text AS constraint_name
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = i.indkey[0]
    LEFT JOIN pg_constraint con
      ON con.conrelid = c.oid AND con.conindid = i.indexrelid AND con.contype IN ('u', 'p')
    WHERE n.nspname = 'public'
      AND c.relname = 'assessments'
      AND a.attname = 'client_ref'
      AND i.indnatts = 1
      AND i.indisunique
      AND NOT i.indisprimary
      AND i.indpred IS NULL
      AND i.indexprs IS NULL
  LOOP
    IF old.constraint_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.assessments DROP CONSTRAINT %I', old.constraint_name);
    ELSE
      EXECUTE format('DROP INDEX IF EXISTS %s', old.index_name);
    END IF;
    RAISE NOTICE 'Dropped %, the unique key on assessments.client_ref alone', old.index_name;
  END LOOP;
END $$;

COMMIT;

-- ROLLBACK (only while no two evaluators share a client_ref, or the unique key fails):
--
--   BEGIN;
--   ALTER TABLE public.assessments
--     ADD CONSTRAINT assessments_client_ref_key UNIQUE (client_ref);
--   DROP INDEX IF EXISTS public.uq_assessments_evaluator_client_ref;
--   COMMIT;
