-- PRICE DECIMALS: test, run after PRICE_DECIMAL.sql. It saves nothing: it uses a
-- made-up product and always ends with an error on purpose, which rolls everything
-- back. The error text shows the results.
-- Expected last line: ALL OK (rolled back, nothing saved)

DO $test$
DECLARE
  u_owner uuid;
  u_wh    uuid;
  v_wh    uuid;
  v_batch uuid;
  v_cat   uuid;
  v_tag   text := upper(left(gen_random_uuid()::text, 6));
  v_p     uuid := gen_random_uuid();
  v_line  uuid;
  v_err   text;
  v_out   text := '';
BEGIN
  -- 1. the three price columns take 2 digits after the point
  IF (SELECT count(*) FROM pg_attribute
      WHERE attrelid = 'public.products'::regclass
        AND attname IN ('price', 'recommended_price', 'sale_price')
        AND format_type(atttypid, atttypmod) = 'numeric(14,2)') <> 3
  THEN RAISE EXCEPTION 'FAILED 1: column types'; END IF;
  v_out := v_out || E'\n1 price, recommended_price, sale_price are numeric(14,2): ok';

  -- 2. the view is back, with decimal sale_price, and the app can still read it
  IF (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
      WHERE attrelid = 'public.v_products_browser'::regclass AND attname = 'sale_price') <> 'numeric(14,2)'
  THEN RAISE EXCEPTION 'FAILED 2: view'; END IF;
  IF NOT has_table_privilege('authenticated', 'public.v_products_browser', 'SELECT')
  THEN RAISE EXCEPTION 'FAILED 2b: the app lost access to the view'; END IF;
  PERFORM 1 FROM public.v_products_browser LIMIT 1;
  v_out := v_out || E'\n2 v_products_browser made again, readable by the app: ok';

  -- 3. decimals are kept, a 3rd digit is rounded
  INSERT INTO products (id, name, sku, created_at, price, recommended_price, sale_price)
  VALUES (v_p, 'TEST price', 'TESTPRICE-' || v_tag, now(), 12.345, 15.5, 19.99);
  IF (SELECT price FROM products WHERE id = v_p) <> 12.35
     OR (SELECT recommended_price FROM products WHERE id = v_p) <> 15.50
     OR (SELECT sale_price FROM products WHERE id = v_p) <> 19.99
  THEN RAISE EXCEPTION 'FAILED 3: %', (SELECT row(price, recommended_price, sale_price) FROM products WHERE id = v_p); END IF;
  v_out := v_out || E'\n3 12.345 -> 12.35, 15.5 and 19.99 kept: ok';

  -- 4. the price rules still work (a negative price is refused)
  v_err := NULL;
  BEGIN
    UPDATE products SET price = -1 WHERE id = v_p;
  EXCEPTION WHEN check_violation THEN v_err := SQLERRM; END;
  IF v_err IS NULL THEN RAISE EXCEPTION 'FAILED 4: a negative price was accepted'; END IF;
  v_out := v_out || E'\n4 price rules still checked (negative refused): ok';

  -- 5. a product made from an incoming line keeps its decimal price
  ALTER TABLE public.incoming_batch_items DISABLE TRIGGER trg_telegram_incoming_item;
  SELECT u.user_id INTO u_owner FROM users_list u JOIN roles r ON r.id = u.user_role
  WHERE u.is_approved IS TRUE AND lower(trim(r.name)) = 'owner' LIMIT 1;
  SELECT id INTO v_wh FROM locations WHERE location_name = 'Ombor';
  SELECT id INTO v_cat FROM categories ORDER BY name LIMIT 1;
  SELECT id INTO v_batch FROM incoming_batches WHERE lower(status) = 'open' ORDER BY created_at DESC LIMIT 1;
  FOR v_err IN SELECT user_id::text FROM users_list WHERE is_approved IS TRUE ORDER BY user_id LOOP
    PERFORM set_config('request.jwt.claim.sub', v_err, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_err)::text, true);
    IF public.fn_is_warehouse_user() THEN u_wh := v_err::uuid; EXIT; END IF;
  END LOOP;
  IF v_batch IS NULL OR u_owner IS NULL OR u_wh IS NULL OR v_wh IS NULL OR v_cat IS NULL THEN
    v_out := v_out || E'\n5 (no open incoming batch or user found: skipped)';
  ELSE
    PERFORM set_config('request.jwt.claim.sub', u_owner::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', u_owner)::text, true);
    INSERT INTO incoming_batch_items (id, batch_id, product_name, sku, quantity, price, status, requested_by, created_at, category_id)
    VALUES (gen_random_uuid(), v_batch, 'TEST price new', 'TESTPRICE-N-' || v_tag, 1, 7.75, 'draft', u_owner, now(), v_cat)
    RETURNING id INTO v_line;
    UPDATE incoming_batch_items SET status = 'sent', sent_at = now() WHERE id = v_line;
    PERFORM set_config('request.jwt.claim.sub', u_wh::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', u_wh)::text, true);
    PERFORM fn_receive_incoming_item(v_line, v_wh, 1, u_wh);
    IF (SELECT price FROM products WHERE lower(sku) = lower('TESTPRICE-N-' || v_tag)) IS DISTINCT FROM 7.75
    THEN RAISE EXCEPTION 'FAILED 5: %', (SELECT price FROM products WHERE lower(sku) = lower('TESTPRICE-N-' || v_tag)); END IF;
    v_out := v_out || E'\n5 incoming line 7.75 -> new product price 7.75: ok';
  END IF;

  RAISE EXCEPTION '%', v_out || E'\nALL OK (rolled back, nothing saved)';
END
$test$;
