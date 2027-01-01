-- PRICE DECIMALS — READ ONLY (changes nothing).
-- What changing prices to 2 digits after the point must fit:
--   1 column : every price-like column (price, cost, amount, total, sum) and its type
--   2 depends: views, rules, policies, constraints that use those columns
--              (they can block a type change and must be handled in the same SQL)
--   3 function: full text of every function that works with prices
-- Run it and copy the whole result back.

WITH cols AS (
  SELECT c.oid AS rel, a.attnum, c.relname, a.attname,
         format_type(a.atttypid, a.atttypmod) AS type, c.relkind
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relkind IN ('r', 'v', 'm', 'p')
    AND a.attnum > 0 AND NOT a.attisdropped
    AND a.attname ~* '(price|cost|amount|total|sum)'
)
SELECT '1 column' AS part,
       relname || '.' || attname AS name,
       type || CASE relkind WHEN 'v' THEN '  (view)' WHEN 'm' THEN '  (materialized view)' ELSE '' END
       || COALESCE('  default ' || (SELECT pg_get_expr(d.adbin, d.adrelid) FROM pg_attrdef d
                                    WHERE d.adrelid = cols.rel AND d.adnum = cols.attnum), '') AS detail
FROM cols

UNION ALL
-- anything that depends on a price column of a table
SELECT '2 depends',
       cols.relname || '.' || cols.attname,
       pg_describe_object(d.classid, d.objid, d.objsubid)
       || COALESCE(' -> ' || (SELECT v.oid::regclass::text FROM pg_rewrite r JOIN pg_class v ON v.oid = r.ev_class
                               WHERE d.classid = 'pg_rewrite'::regclass AND r.oid = d.objid), '')
FROM cols
JOIN pg_depend d ON d.refobjid = cols.rel AND d.refobjsubid = cols.attnum
WHERE cols.relkind IN ('r', 'p')
  AND d.deptype = 'n'

UNION ALL
SELECT '3 function', p.proname::text, pg_get_functiondef(p.oid)
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.prokind = 'f'
  AND pg_get_functiondef(p.oid) ~* 'price'

ORDER BY 1, 2;
