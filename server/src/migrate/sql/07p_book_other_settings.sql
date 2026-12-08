-- The old book settings of type OTHERSETTING (BookSubMst Bok_RptName, on when Bok_Location is 1), brought over from the
-- old databases when they are present on this server. Safe to run again.
-- Kept on the book as extra.otherSettings = { "<name>": true }, e.g. YARN PURCHASE A/C NEW: InsuranceCalOnUnitBase
-- (insurance is Rs per kg, not a % of the amount); YARN SALES TAX A/C (UMIYA): TranspoterFillFromPur;
-- DISPATCH SCHEDULE: PtyGroupLimitChecking (the party group's credit limit is checked on save).
DO $$
BEGIN
  IF to_regclass('legacy_umiya24."BookSubMst"') IS NULL THEN RETURN; END IF;
  WITH rows AS (
    SELECT btrim(t."Bok_Code") AS book, btrim(t."Bok_RptName") AS name, btrim(coalesce(t."Bok_Location", '')) AS loc
      FROM legacy_umiya24."BookSubMst" t
     WHERE t."Bok_Type" = 'OTHERSETTING' AND coalesce(btrim(t."Bok_RptName"), '') <> ''
    UNION ALL
    SELECT btrim(t."Bok_Code"), btrim(t."Bok_RptName"), btrim(coalesce(t."Bok_Location", ''))
      FROM legacy_umiya20."BookSubMst" t
     WHERE to_regclass('legacy_umiya20."BookSubMst"') IS NOT NULL AND t."Bok_Type" = 'OTHERSETTING' AND coalesce(btrim(t."Bok_RptName"), '') <> ''
       AND NOT EXISTS (SELECT 1 FROM legacy_umiya24."BookSubMst" u WHERE btrim(u."Bok_Code") = btrim(t."Bok_Code"))
  ), per_book AS (
    SELECT book, coalesce(jsonb_object_agg(name, true) FILTER (WHERE loc IN ('1', 'True', 'true')), '{}'::jsonb) AS os
      FROM rows GROUP BY book
  )
  UPDATE books b
     SET extra = coalesce(b.extra, '{}'::jsonb) || jsonb_build_object('otherSettings', p.os)
    FROM per_book p
   WHERE b.legacy_code = p.book;
END $$;
--> statement-breakpoint
-- The old form settings (FormSettingMst: FrmSetting_Id, the forms it applies to, on or off, a value) — one set for the
-- business, kept on each master company as extra.formSettings = { "<id>": { "on": …, "forms": [...], "value": …, "desc": … } };
-- e.g. 16 "GST Validation Require At Save Time?" (SAL): a sale bill needs the party's GST No.
DO $$
BEGIN
  IF to_regclass('legacy_umiya24."FormSettingMst"') IS NULL THEN RETURN; END IF;
  WITH r AS (
    SELECT jsonb_object_agg(btrim(t."FrmSetting_Id"), jsonb_build_object(
             'on', coalesce(t."FrmSetting_Bool", '0') IN ('1', 'True', 'true'),
             'forms', to_jsonb(array_remove(regexp_split_to_array(replace(coalesce(t."FrmSetting_Type", ''), ' ', ''), ','), '')),
             'value', nullif(btrim(coalesce(t."FrmSetting_Value", '')), ''),
             'desc', btrim(coalesce(t."FrmSetting_Desc", ''))
           )) AS fs
      FROM legacy_umiya24."FormSettingMst" t
     WHERE btrim(coalesce(t."FrmSetting_Id", '')) ~ '^[0-9]+$'
  )
  UPDATE companies c
     SET extra = coalesce(c.extra, '{}'::jsonb) || jsonb_build_object('formSettings', r.fs)
    FROM r
   WHERE r.fs IS NOT NULL AND c.master_company_id IS NULL;
END $$;
--> statement-breakpoint
-- The old Bank Master (DescriptionMst Desc_type BANK — the party's bank on a bank receipt), kept as master values of
-- kind BANKNAME with the old code, for each master company. Safe to run again.
DO $$
BEGIN
  IF to_regclass('public.lookups') IS NULL THEN RETURN; END IF;
  INSERT INTO master_values (company_id, kind, name, legacy_code)
  SELECT c.id, 'BANKNAME', left(btrim(l.name), 240), l.code
    FROM public.lookups l CROSS JOIN companies c
   WHERE l.type = 'BANK' AND coalesce(btrim(l.name), '') <> '' AND c.master_company_id IS NULL
  ON CONFLICT (company_id, kind, legacy_code) DO NOTHING;
END $$;
