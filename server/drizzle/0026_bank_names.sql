-- The old Bank Master (DescriptionMst Desc_type BANK — the list of the Bank Name column on a bank receipt), kept as
-- master values of kind BANKNAME with the old code for each master company. (Added to 0021 after it had already run on
-- a server, so it is run here again.) Safe to run again.
DO $$
BEGIN
  IF to_regclass('public.lookups') IS NULL THEN RETURN; END IF;
  INSERT INTO master_values (company_id, kind, name, legacy_code)
  SELECT c.id, 'BANKNAME', left(btrim(l.name), 240), l.code
    FROM public.lookups l CROSS JOIN companies c
   WHERE l.type = 'BANK' AND coalesce(btrim(l.name), '') <> '' AND c.master_company_id IS NULL
  ON CONFLICT (company_id, kind, legacy_code) DO NOTHING;
END $$;
--> statement-breakpoint
-- Without the conversion's lookup table, straight from the old archive (legacy_<db>."DescriptionMst").
DO $$
DECLARE s text;
BEGIN
  FOR s IN SELECT table_schema FROM information_schema.tables WHERE table_schema LIKE 'legacy\_%' AND table_name = 'DescriptionMst' ORDER BY table_schema DESC LOOP
    EXECUTE format($q$
      INSERT INTO master_values (company_id, kind, name, legacy_code)
      SELECT c.id, 'BANKNAME', left(btrim(d."Desc_Name"), 240), d."Desc_Code"
        FROM %I."DescriptionMst" d CROSS JOIN companies c
       WHERE upper(btrim(d."Desc_type")) = 'BANK' AND coalesce(btrim(d."Desc_Name"), '') <> '' AND c.master_company_id IS NULL
      ON CONFLICT (company_id, kind, legacy_code) DO NOTHING$q$, s);
  END LOOP;
END $$;
