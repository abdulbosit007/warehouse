-- INCOMING_MULTI_OPEN.sql
-- Lets the owner make a new incoming batch while another batch of the same origin
-- is still open (the app allows it since 9209e5e; this database rule still refused it).
--
-- Removes only the trigger. Its function fn_incoming_batches_single_open_per_origin
-- stays, so INCOMING_MULTI_OPEN_UNDO.sql can switch the rule back on exactly as it was.
-- Test afterwards: INCOMING_MULTI_OPEN_TEST.sql (saves nothing).

DROP TRIGGER IF EXISTS trg_incoming_batches_single_open_per_origin ON public.incoming_batches;
