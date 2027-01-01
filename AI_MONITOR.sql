-- =============================================================================
-- AI_MONITOR.sql  —  the owner sees how the assistant is used
--                    (Settings → Assistant; run AI_QUESTIONS.sql first)
--
--   * ai_questions gets three columns: which data was read for an answer, which AI
--     model answered, and about what it cost. Earlier questions get their cost here.
--   * The OWNER may read the table in the app. Nobody else can, and nobody can
--     change it from the app; only the Edge Function writes it, as before.
--
-- Run this BEFORE deploying the new version of the Edge Function.
-- One transaction, ends with a rolled-back test ("TEST PASSED").
-- Can be run again: what is already there is kept.
-- Undo: AI_MONITOR_UNDO.sql
-- =============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.ai_questions') IS NULL OR to_regprocedure('public.fn_is_owner_user()') IS NULL THEN
    RAISE EXCEPTION 'STOPPED: ai_questions or fn_is_owner_user() not found. Nothing was changed.';
  END IF;
END $$;

ALTER TABLE public.ai_questions
  ADD COLUMN IF NOT EXISTS lookups  jsonb,    -- [{ name, args, error? }]: the data read for this answer
  ADD COLUMN IF NOT EXISTS model    text,     -- empty = before this step: gemini-3.1-flash-lite
  ADD COLUMN IF NOT EXISTS cost_usd numeric;  -- an estimate from Google's prices of that day

-- earlier questions, by the prices of gemini-3.1-flash-lite (sound costs double)
UPDATE public.ai_questions
SET cost_usd = round((tokens_in * CASE WHEN answer_type = 'SPEECH' THEN 0.5 ELSE 0.25 END
                      + coalesce(tokens_out, 0) * 1.5) / 1000000, 6)
WHERE cost_usd IS NULL AND tokens_in IS NOT NULL
  AND (model IS NULL OR model = 'gemini-3.1-flash-lite');

CREATE INDEX IF NOT EXISTS ai_questions_time ON public.ai_questions (created_at);

GRANT SELECT ON public.ai_questions TO authenticated;
DROP POLICY IF EXISTS ai_questions_owner_read ON public.ai_questions;
CREATE POLICY ai_questions_owner_read ON public.ai_questions
  FOR SELECT TO authenticated USING ((SELECT public.fn_is_owner_user()));

COMMIT;

-- ── TEST (changes nothing, always rolled back) ──────────────────────────────────
-- Expected: an error starting with "TEST PASSED". That error is the good result.
DO $$
DECLARE
  v_owner uuid;
  v_staff uuid;
  v_n int;
BEGIN
  SELECT u.user_id INTO v_owner FROM public.users_list u JOIN public.roles r ON r.id = u.user_role
  WHERE lower(trim(r.name)) = 'owner' AND u.is_approved AND u.user_id IS NOT NULL LIMIT 1;
  SELECT u.user_id INTO v_staff FROM public.users_list u JOIN public.roles r ON r.id = u.user_role
  WHERE lower(trim(r.name)) <> 'owner' AND u.is_approved AND u.user_id IS NOT NULL LIMIT 1;
  IF v_owner IS NULL OR v_staff IS NULL THEN
    RAISE EXCEPTION 'TEST SKIPPED: no owner or staff user found (rolled back)';
  END IF;

  -- the Edge Function can write the new columns
  SET LOCAL ROLE service_role;
  INSERT INTO public.ai_questions (user_id, role, lang, question, model, cost_usd, lookups)
  VALUES (v_staff, 'branch', 'uz', 'ai monitor test', 'm', 0.0035, '[{"name":"stock","args":{}}]');
  RESET ROLE;

  -- the owner sees it
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.ai_questions WHERE question = 'ai monitor test';
  RESET ROLE;
  IF v_n <> 1 THEN RAISE EXCEPTION 'TEST FAILED: the owner sees % rows (rolled back)', v_n; END IF;

  -- the person who asked does not
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_staff::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.ai_questions;
  RESET ROLE;
  IF v_n <> 0 THEN RAISE EXCEPTION 'TEST FAILED: another user sees % rows (rolled back)', v_n; END IF;

  IF has_table_privilege('authenticated', 'public.ai_questions', 'INSERT, UPDATE, DELETE')
     OR has_table_privilege('anon', 'public.ai_questions', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'TEST FAILED: the app can change ai_questions, or visitors can reach it (rolled back)';
  END IF;

  RAISE EXCEPTION 'TEST PASSED (rolled back, nothing saved)';
END $$;
