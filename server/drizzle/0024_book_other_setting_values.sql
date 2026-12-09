-- The value an old book setting of type OTHERSETTING carries (BookSubMst Bok_PageSize), for the settings that are on and
-- have one, e.g. YARN PURCHASE A/C NEW: PurImportBillShouldNotWorkOverDays = 7 (bills brought in from the mill's Excel
-- must be approved within 7 days before more can be imported). Kept as books.extra.otherSettingValues. Safe to run again.
DO $$
BEGIN
  IF to_regclass('legacy_umiya24."BookSubMst"') IS NULL THEN RETURN; END IF;
  WITH rows AS (
    SELECT btrim(t."Bok_Code") AS book, btrim(t."Bok_RptName") AS name, btrim(coalesce(t."Bok_PageSize", '')) AS val
      FROM legacy_umiya24."BookSubMst" t
     WHERE t."Bok_Type" = 'OTHERSETTING' AND btrim(coalesce(t."Bok_Location", '')) IN ('1', 'True', 'true')
       AND btrim(coalesce(t."Bok_PageSize", '')) NOT IN ('', '0')
  ), per_book AS (SELECT book, jsonb_object_agg(name, val) AS v FROM rows GROUP BY book)
  UPDATE books b SET extra = coalesce(b.extra, '{}'::jsonb) || jsonb_build_object('otherSettingValues', p.v)
    FROM per_book p WHERE b.legacy_code = p.book;
END $$;
