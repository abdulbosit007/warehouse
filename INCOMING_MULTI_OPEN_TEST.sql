-- INCOMING_MULTI_OPEN_TEST.sql  —  run AFTER INCOMING_MULTI_OPEN.sql. Saves nothing.
-- Makes two open batches of the same origin, checks both exist, then undoes everything.
-- Expected result: an error message that starts with "ALL OK". That message is how
-- the test undoes its own work; it is the good outcome.
-- Any other error (e.g. "Cannot create new uzbek batch") = the rule is still on.

DO $$
DECLARE
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_open int;
BEGIN
  INSERT INTO public.incoming_batches (id, status, origin, created_at) VALUES (v_a, 'open', 'uzbek', now());
  INSERT INTO public.incoming_batches (id, status, origin, created_at) VALUES (v_b, 'open', 'uzbek', now());

  SELECT count(*) INTO v_open FROM public.incoming_batches WHERE id IN (v_a, v_b) AND status = 'open';
  IF v_open <> 2 THEN
    RAISE EXCEPTION 'FAILED: expected 2 open test batches, found %', v_open;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_trigger
             WHERE tgrelid = 'public.incoming_batches'::regclass
               AND tgname = 'trg_incoming_batches_single_open_per_origin') THEN
    RAISE EXCEPTION 'FAILED: the one-open-batch trigger is still there';
  END IF;

  RAISE EXCEPTION 'ALL OK (rolled back, nothing saved): two open batches of one origin are allowed';
END $$;
