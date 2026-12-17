-- Year End Process stock account mapping (old DescriptionMst Desc_type 'YearEndProcessACMap': Desc_Name = Closing
-- Stock account, Desc_Address = Closing Stock Inventory account, Desc_Pincode = Opening (inventory) stock account),
-- kept on the master company as extra.yearEndMap.
DO $$
DECLARE m record; cs int; ci int; oi int;
BEGIN
  IF to_regclass('legacy_umiya24."DescriptionMst"') IS NULL THEN RETURN; END IF;
  SELECT "Desc_Name" AS n, "Desc_Address" AS a, "Desc_Pincode" AS p INTO m FROM legacy_umiya24."DescriptionMst" WHERE "Desc_type" = 'YearEndProcessACMap' LIMIT 1;
  IF m IS NULL THEN RETURN; END IF;
  SELECT entity_id INTO cs FROM legacy_refs WHERE entity = 'account' AND legacy_db = 'UMIYA24' AND legacy_table = 'PartyMst' AND legacy_key = m.n LIMIT 1;
  SELECT entity_id INTO ci FROM legacy_refs WHERE entity = 'account' AND legacy_db = 'UMIYA24' AND legacy_table = 'PartyMst' AND legacy_key = m.a LIMIT 1;
  SELECT entity_id INTO oi FROM legacy_refs WHERE entity = 'account' AND legacy_db = 'UMIYA24' AND legacy_table = 'PartyMst' AND legacy_key = m.p LIMIT 1;
  UPDATE companies c SET extra = coalesce(c.extra, '{}'::jsonb) || jsonb_build_object('yearEndMap', jsonb_build_object('closingStockId', cs, 'closingInvId', ci, 'openingInvId', oi))
   WHERE c.id IN (SELECT DISTINCT a.company_id FROM accounts a WHERE a.id IN (cs, ci, oi))
     AND NOT (coalesce(c.extra, '{}'::jsonb) ? 'yearEndMap');
END $$;
