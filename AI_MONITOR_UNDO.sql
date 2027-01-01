-- Undo of AI_MONITOR.sql: the owner's page stops working and the three columns are
-- deleted (which data was read, which model, the cost). The questions and answers stay.
-- First deploy the previous version of the Edge Function: the new one writes these columns.
BEGIN;
DROP POLICY IF EXISTS ai_questions_owner_read ON public.ai_questions;
REVOKE SELECT ON public.ai_questions FROM authenticated;
DROP INDEX IF EXISTS public.ai_questions_time;
ALTER TABLE public.ai_questions DROP COLUMN IF EXISTS lookups, DROP COLUMN IF EXISTS model, DROP COLUMN IF EXISTS cost_usd;
COMMIT;
