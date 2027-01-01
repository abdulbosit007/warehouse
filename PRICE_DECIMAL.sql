-- PRICE DECIMALS: product prices take 2 digits after the point (12.50).
--   products.price, products.recommended_price, products.sale_price:
--   integer → numeric(14,2). Every existing price stays exactly the same.
-- Incoming line prices are already decimal; a product made from an incoming line now
-- keeps its decimal price (7.75 stayed 8 before).
-- The view v_products_browser uses sale_price, so it is saved, dropped and made again
-- word for word (same owner, options and permissions).
-- The price check rules stay as they are (they are checked again automatically).
-- Undo: PRICE_DECIMAL_UNDO.sql (back to whole numbers, rounding any decimals).
-- Test: PRICE_DECIMAL_TEST.sql

BEGIN;

DO $price$
DECLARE
  v_view   regclass := 'public.v_products_browser'::regclass;
  v_def    text;
  v_opts   text;
  v_owner  text;
  v_grants text[];
  v_g      text;
  v_note   text;
BEGIN
  IF (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
      WHERE attrelid = 'public.products'::regclass AND attname = 'sale_price') <> 'integer' THEN
    RAISE EXCEPTION 'products.sale_price is not integer: already changed? Nothing changed.';
  END IF;
  -- nothing else may be built on the view (it would be lost)
  IF EXISTS (SELECT 1 FROM pg_depend d JOIN pg_rewrite r ON r.oid = d.objid
             WHERE d.refobjid = v_view AND r.ev_class <> v_view) THEN
    RAISE EXCEPTION 'Another view uses v_products_browser: nothing changed. Send me this message.';
  END IF;

  -- save the view as it is
  v_def   := pg_get_viewdef(v_view, false);
  v_note  := obj_description(v_view, 'pg_class');
  SELECT array_to_string(reloptions, ', '), pg_get_userbyid(relowner) INTO v_opts, v_owner
  FROM pg_class WHERE oid = v_view;
  SELECT array_agg(format('GRANT %s ON public.v_products_browser TO %s', a.privilege_type,
                          CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END))
  INTO v_grants
  FROM pg_class c, aclexplode(c.relacl) a
  WHERE c.oid = v_view AND a.grantee <> c.relowner;

  DROP VIEW public.v_products_browser;

  ALTER TABLE public.products
    ALTER COLUMN price             TYPE numeric(14,2),
    ALTER COLUMN recommended_price TYPE numeric(14,2),
    ALTER COLUMN sale_price        TYPE numeric(14,2);

  -- the view again, word for word
  EXECUTE format('CREATE VIEW public.v_products_browser %s AS %s',
                 CASE WHEN v_opts IS NOT NULL AND v_opts <> '' THEN 'WITH (' || v_opts || ')' ELSE '' END,
                 v_def);
  EXECUTE format('ALTER VIEW public.v_products_browser OWNER TO %I', v_owner);
  FOREACH v_g IN ARRAY COALESCE(v_grants, '{}') LOOP
    EXECUTE v_g;
  END LOOP;
  IF v_note IS NOT NULL THEN
    EXECUTE format('COMMENT ON VIEW public.v_products_browser IS %L', v_note);
  END IF;
END
$price$;

COMMIT;
