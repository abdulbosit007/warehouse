-- AI_QUESTIONS_UNDO.sql  —  reverses AI_QUESTIONS.sql
-- Deletes the log of questions asked to the help assistant. The assistant stops
-- answering until the table exists again. Nothing else uses this table.
DROP TABLE IF EXISTS public.ai_questions;
