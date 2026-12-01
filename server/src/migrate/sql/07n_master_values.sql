-- Same as drizzle/0019 for a fresh import (the migration runs before the data is there).
-- The old software's small masters come over from the old databases (when they are present on this server).
-- Rows of UMIYA24, and those of UMIYA20 that UMIYA24 does not have. Shared masters belong to the master company. Safe to run again.
CREATE OR REPLACE FUNCTION pg_temp.old_rows(tbl text, keycol text, only24 boolean DEFAULT false) RETURNS TABLE (k text, j jsonb) LANGUAGE plpgsql AS $$
BEGIN
  -- every row of UMIYA24, and the rows of UMIYA20 that UMIYA24 does not have
  IF to_regclass(format('legacy_umiya24.%I', tbl)) IS NOT NULL THEN
    RETURN QUERY EXECUTE format('SELECT btrim((t.%I)::text), jsonb_strip_nulls(to_jsonb(t) - ''_row'' - ''_sha'') FROM legacy_umiya24.%I t WHERE t.%I IS NOT NULL', keycol, tbl, keycol);
    IF NOT only24 AND to_regclass(format('legacy_umiya20.%I', tbl)) IS NOT NULL THEN
      RETURN QUERY EXECUTE format('SELECT btrim((t.%I)::text), jsonb_strip_nulls(to_jsonb(t) - ''_row'' - ''_sha'') FROM legacy_umiya20.%I t WHERE t.%I IS NOT NULL AND NOT EXISTS (SELECT 1 FROM legacy_umiya24.%I u WHERE btrim((u.%I)::text) = btrim((t.%I)::text))', keycol, tbl, keycol, tbl, keycol, keycol);
    END IF;
  END IF;
END $$;

CREATE TEMP TABLE mv_src (kind text, code text, name text, legacy text, extra jsonb, active boolean);

-- DescriptionMst: Area, City, State, Country, Grade, Twist, Design, Item Main Group
INSERT INTO mv_src
SELECT CASE j->>'Desc_type' WHEN 'AREA' THEN 'AREA' WHEN 'CITY' THEN 'CITY' WHEN 'STATE' THEN 'STATE' WHEN 'COUNTRY' THEN 'COUNTRY'
         WHEN 'Grade' THEN 'GRADE' WHEN 'Twist' THEN 'TWIST' WHEN 'Design' THEN 'DESIGN' WHEN 'IMAINGRP' THEN 'IMAINGRP' END,
       nullif(btrim(coalesce(j->>'Desc_GroupCodes', '')), ''), btrim(j->>'Desc_Name'), k, jsonb_strip_nulls(j),
       coalesce(upper(j->>'Desc_Block'), 'NO') <> 'YES'
  FROM pg_temp.old_rows('DescriptionMst', 'Desc_Code')
 WHERE j->>'Desc_type' IN ('AREA', 'CITY', 'STATE', 'COUNTRY', 'Grade', 'Twist', 'Design', 'IMAINGRP') AND btrim(coalesce(j->>'Desc_Name', '')) <> '';

INSERT INTO mv_src SELECT 'UNIT', NULL, btrim(j->>'Unit_Name'), k, jsonb_strip_nulls(j), true FROM pg_temp.old_rows('UnitMst', 'Unit_Code') WHERE btrim(coalesce(j->>'Unit_Name', '')) <> '';

INSERT INTO mv_src SELECT 'NARRATION', NULL, btrim(j->>'Narr_Text'), k, jsonb_strip_nulls(j), true FROM pg_temp.old_rows('NarrationMst', 'Narr_Code') WHERE btrim(coalesce(j->>'Narr_Text', '')) <> '';

INSERT INTO mv_src SELECT 'TDS', k, btrim(coalesce(nullif(j->>'Tds_Section', ''), j->>'Tds_Desc', k)), k, jsonb_strip_nulls(j), true FROM pg_temp.old_rows('TdsMst', 'Tds_Code');

-- Tax Slab Master: TaxMst with its rate rows (TaxSubMst) in extra.rates
INSERT INTO mv_src
SELECT 'TAXSLAB', t.k, btrim(coalesce(nullif(t.j->>'Tax_Name', ''), t.k)), t.k,
       jsonb_strip_nulls(t.j) || jsonb_build_object('rates', coalesce((
         SELECT jsonb_agg(jsonb_build_object('cgst', s.j->>'TaxS_CGst', 'sgst', s.j->>'TaxS_SGst', 'igst', s.j->>'TaxS_IGst', 'cess', s.j->>'TaxS_CessGst',
                                            'date', left(s.j->>'TaxS_ApplicableDt', 10)) ORDER BY (s.j->>'TaxS_ApplicableDt'))
           FROM pg_temp.old_rows('TaxSubMst', 'TaxS_Auto', true) s WHERE s.j->>'TaxS_Code' = t.k), '[]'::jsonb)), true
  FROM pg_temp.old_rows('TaxMst', 'Tax_Code') t;

INSERT INTO mv_src SELECT 'BRANCH', k, btrim(coalesce(nullif(j->>'BRN_NAME', ''), k)), k, jsonb_strip_nulls(j), true FROM pg_temp.old_rows('BranchMst', 'BRN_CODE');

INSERT INTO mv_src SELECT 'MERGE', k, btrim(coalesce(nullif(j->>'MRG_NMBR', ''), k)), k, jsonb_strip_nulls(j), true FROM pg_temp.old_rows('MergeMst', 'MRG_CODE');

INSERT INTO master_values (company_id, kind, code, name, is_active, legacy_code, extra)
SELECT (SELECT id FROM companies WHERE master_company_id IS NULL ORDER BY id LIMIT 1), kind, left(code, 40), left(name, 240), active, left(legacy, 40), extra
  FROM mv_src WHERE kind IS NOT NULL AND EXISTS (SELECT 1 FROM companies)
ON CONFLICT (company_id, kind, legacy_code) DO NOTHING;

-- the place masters point up the old way (Desc_Relation): area → city, city → state, state → country
UPDATE master_values c SET extra = coalesce(c.extra, '{}'::jsonb) || jsonb_build_object('parentId', p.id)
  FROM master_values p
 WHERE c.kind IN ('AREA', 'CITY', 'STATE') AND p.company_id = c.company_id
   AND p.kind = CASE c.kind WHEN 'AREA' THEN 'CITY' WHEN 'CITY' THEN 'STATE' ELSE 'COUNTRY' END
   AND p.legacy_code = c.extra->>'Desc_Relation' AND NOT coalesce(c.extra, '{}'::jsonb) ? 'parentId';

-- Block Party Master: the remark, type, who blocked and when, on the blocked party (old BlockPartyMst)
UPDATE accounts a SET extra = coalesce(a.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('Blok_Rmk', nullif(btrim(b.j->>'Blok_Rmk'), ''), 'Blok_Type', b.j->>'Blok_Type',
         'Blok_Uname', nullif(b.j->>'Blok_Uname', ''), 'Blok_UDatetime', nullif(b.j->>'Blok_UDatetime', ''), 'Blok_PGroupCode', nullif(b.j->>'Blok_PGroupCode', '')))
  FROM pg_temp.old_rows('BlockPartyMst', 'Blok_PCode') b
 WHERE a.legacy_code = b.k AND a.company_id = (SELECT id FROM companies WHERE master_company_id IS NULL ORDER BY id LIMIT 1)
   AND a.status = 'BLOCKED' AND NOT coalesce(a.extra, '{}'::jsonb) ? 'Blok_Type';
