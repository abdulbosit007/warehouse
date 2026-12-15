-- INCOMING_MULTI_OPEN_UNDO.sql  —  reverses INCOMING_MULTI_OPEN.sql
-- Puts back the rule "only one open batch per origin" (the function was kept).
-- Note: if two open batches of one origin exist by then, they stay; the rule only
-- refuses new ones.

DROP TRIGGER IF EXISTS trg_incoming_batches_single_open_per_origin ON public.incoming_batches;
CREATE TRIGGER trg_incoming_batches_single_open_per_origin
  BEFORE INSERT ON public.incoming_batches
  FOR EACH ROW EXECUTE FUNCTION fn_incoming_batches_single_open_per_origin();
