-- Two old settings the entry screens follow, brought over from the old databases (when they are present on this server).
-- Safe to run again.
--
-- 1. A book's account groups and item groups (old BookSubMst rows of type ACCOUNTGP / ITEMGROUP): the party list of an
--    order, bill or challan made in that book shows only the parties of those groups (old CreateParty / LoadGrid), and the
--    item list only those item groups (old FillItemList). Kept on the book as extra.accountGroups / extra.itemGroups.
-- 2. The old validation rules (ValidationMst: V_Index, the forms it applies to, on or off) — one set for the business,
--    kept on each master company as extra.validationRules = { "<index>": { "on": true|false, "forms": [...], "desc": … } }.
CREATE OR REPLACE FUNCTION pg_temp.legacy_rows(tbl text, keycol text) RETURNS TABLE (k text, j jsonb) LANGUAGE plpgsql AS $$
BEGIN
  -- every row of UMIYA24, and the rows of UMIYA20 whose key UMIYA24 does not have
  IF to_regclass(format('legacy_umiya24.%I', tbl)) IS NOT NULL THEN
    RETURN QUERY EXECUTE format('SELECT btrim((t.%I)::text), jsonb_strip_nulls(to_jsonb(t) - ''_row'' - ''_sha'') FROM legacy_umiya24.%I t WHERE t.%I IS NOT NULL', keycol, tbl, keycol);
    IF to_regclass(format('legacy_umiya20.%I', tbl)) IS NOT NULL THEN
      RETURN QUERY EXECUTE format('SELECT btrim((t.%I)::text), jsonb_strip_nulls(to_jsonb(t) - ''_row'' - ''_sha'') FROM legacy_umiya20.%I t WHERE t.%I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM legacy_umiya24.%I u WHERE btrim((u.%I)::text) = btrim((t.%I)::text))', keycol, tbl, keycol, tbl, keycol, keycol);
    END IF;
  END IF;
END $$;
--> statement-breakpoint
WITH sub AS (
  SELECT k AS book, j->>'Bok_Type' AS t, btrim(coalesce(j->>'Bok_GPCode', '')) AS gp, btrim(coalesce(j->>'Bok_ItemCode', '')) AS ig
    FROM pg_temp.legacy_rows('BookSubMst', 'Bok_Code')
   WHERE j->>'Bok_Type' IN ('ACCOUNTGP', 'ITEMGROUP')
), codes AS (
  -- a row may hold one code or a comma list
  SELECT book, t, nullif(btrim(x), '')::int AS code
    FROM sub, LATERAL regexp_split_to_table(CASE WHEN t = 'ACCOUNTGP' THEN gp ELSE ig END, ',') AS x
   WHERE btrim(x) ~ '^[0-9]+$'
), per_book AS (
  SELECT book,
         coalesce(jsonb_agg(DISTINCT code) FILTER (WHERE t = 'ACCOUNTGP'), '[]'::jsonb) AS ag,
         coalesce(jsonb_agg(DISTINCT code) FILTER (WHERE t = 'ITEMGROUP'), '[]'::jsonb) AS ig
    FROM codes GROUP BY book
)
UPDATE books b
   SET extra = coalesce(b.extra, '{}'::jsonb) || jsonb_build_object('accountGroups', p.ag, 'itemGroups', p.ig)
  FROM per_book p
 WHERE b.legacy_code = p.book;
--> statement-breakpoint
WITH r AS (
  SELECT jsonb_object_agg(k, jsonb_build_object(
           'on', coalesce(j->>'V_YN', '0') IN ('1', 'True', 'true'),
           'forms', to_jsonb(array_remove(regexp_split_to_array(replace(coalesce(j->>'V_FormName', ''), ' ', ''), ','), '')),
           'desc', btrim(coalesce(j->>'V_Desc', ''))
         )) AS rules
    FROM pg_temp.legacy_rows('ValidationMst', 'V_Index')
   WHERE k ~ '^[0-9]+$'
)
UPDATE companies c
   SET extra = coalesce(c.extra, '{}'::jsonb) || jsonb_build_object('validationRules', r.rules)
  FROM r
 WHERE r.rules IS NOT NULL AND c.master_company_id IS NULL;
--> statement-breakpoint
-- 3. The cost center of the old orders (QuotationMst Sal_CostCenter, the old code of a cost center), which the import left empty
WITH src AS (
  SELECT k AS code, j->>'Sal_CostCenter' AS cc FROM pg_temp.legacy_rows('QuotationMst', 'Sal_Code') WHERE coalesce(j->>'Sal_CostCenter', '') <> ''
)
UPDATE vouchers v
   SET cost_center_id = c.id
  FROM src, cost_centers c, companies co
 WHERE v.type IN ('SALES_ORDER', 'PURCHASE_ORDER') AND v.cost_center_id IS NULL AND v.legacy_code = src.code
   AND co.id = v.company_id AND c.company_id = coalesce(co.master_company_id, co.id) AND c.legacy_code = src.cc;
--> statement-breakpoint
-- 4. The item of each old lot (LotMst FIN_I_CODE), which the import left empty: the order form's Lot No list is the lots of
--    the line's item and brand (old validation rule 64)
UPDATE lots l
   SET item_id = i.id
  FROM items i, companies co
 WHERE l.item_id IS NULL AND co.id = l.company_id AND i.company_id = coalesce(co.master_company_id, co.id)
   AND i.legacy_code = nullif(btrim(l.extra->>'FIN_I_CODE'), '');
