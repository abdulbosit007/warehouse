-- PRICE DECIMALS undo: product prices back to whole numbers (integer).
-- A price with decimals is rounded (12.50 → 13, 12.49 → 12): nothing else changes.
-- The view v_products_browser is saved, dropped and made again word for word.

BEGIN;

DO $undo$
DECLARE
  v_view   regclass := 'public.v_products_browser'::regclass;
  v_def    text;
  v_opts   text;
  v_owner  text;
  v_grants text[];
  v_g      text;
  v_note   text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_depend d JOIN pg_rewrite r ON r.oid = d.objid
             WHERE d.refobjid = v_view AND r.ev_class <> v_view) THEN
    RAISE EXCEPTION 'Another view uses v_products_browser: nothing changed. Send me this message.';
  END IF;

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
    ALTER COLUMN price             TYPE integer USING round(price)::integer,
    ALTER COLUMN recommended_price TYPE integer USING round(recommended_price)::integer,
    ALTER COLUMN sale_price        TYPE integer USING round(sale_price)::integer;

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
$undo$;

COMMIT;
