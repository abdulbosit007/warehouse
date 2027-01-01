-- =============================================================================
-- AI_QUESTIONS.sql  —  log of the help assistant (Edge Function "ai-assistant")
--
-- One row per question: used for the daily limit per user, to see the cost
-- (tokens), and to find questions the help articles don't answer.
-- App users can't read or write it; only the Edge Function can, and you here in
-- the SQL editor. No existing table is changed.
-- One transaction, ends with a rolled-back test ("TEST PASSED").
-- Undo: AI_QUESTIONS_UNDO.sql
-- =============================================================================

BEGIN;

CREATE TABLE public.ai_questions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  user_id     uuid NOT NULL,                        -- users_list.user_id (no link, so a user can still be deleted)
  role        text NOT NULL,                        -- owner / warehouse / branch
  lang        text NOT NULL,                        -- uz / uzc / ru / en
  question    text NOT NULL,
  answer      text,
  answer_type text NOT NULL DEFAULT 'PENDING',      -- ANSWER, NO_INFO, DATA, ACTION, BUG, CHAT, OFF_TOPIC, REFUSED, LIMIT, ERROR
  tokens_in   integer,
  tokens_out  integer
);
CREATE INDEX ai_questions_user_time ON public.ai_questions (user_id, created_at);

ALTER TABLE public.ai_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ai_questions TO service_role;

COMMIT;

-- ── TEST (changes nothing, always rolled back) ──────────────────────────────────
-- Expected: an error starting with "TEST PASSED". That error is the good result.
DO $$
DECLARE
  v_type text;
BEGIN
  SET LOCAL ROLE service_role;
  INSERT INTO public.ai_questions (user_id, role, lang, question) VALUES (gen_random_uuid(), 'owner', 'uz', 'test')
    RETURNING answer_type INTO v_type;
  UPDATE public.ai_questions SET answer = 'ok' WHERE question = 'test';
  RESET ROLE;
  IF v_type <> 'PENDING' THEN RAISE EXCEPTION 'TEST FAILED: default type is %', v_type; END IF;

  IF has_table_privilege('authenticated', 'public.ai_questions', 'SELECT, INSERT, UPDATE, DELETE')
     OR has_table_privilege('anon', 'public.ai_questions', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'TEST FAILED: app users can reach ai_questions';
  END IF;

  RAISE EXCEPTION 'TEST PASSED (rolled back, nothing saved)';
END $$;
