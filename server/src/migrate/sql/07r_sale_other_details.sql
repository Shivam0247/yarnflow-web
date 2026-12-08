-- The old sale bill's Other Details that had no place yet (FrmPlySaleBill VGridControl1): Godown (the transport godown
-- the goods go from, BrokerMst type GODOWN), Tran Doc No / Dt, Driver License, Adj Bill No / Dt, P.O. No, Haste,
-- Parcel No, Policy No, Currency, No of Parcel and the Supplier No (mill) — brought over from the old databases when they are present on this
-- server, into the bill's extra (dates DD-MM-YYYY) / its own columns. The Currency and Insurance Policy lists become
-- master values. Safe to run again.
DO $$
BEGIN
  IF to_regclass('public.lookups') IS NULL THEN RETURN; END IF;
  INSERT INTO master_values (company_id, kind, code, name, legacy_code)
  SELECT c.id, CASE WHEN l.type = 'CURRENCY' THEN 'CURRENCY' ELSE 'SALPOLICY' END,
         CASE WHEN l.type = 'CURRENCY' THEN CASE WHEN l.name ILIKE '%rupee%' THEN 'INR' WHEN l.name ILIKE '%dollar%' THEN 'USD' WHEN l.name ILIKE '%euro%' THEN 'EUR' ELSE left(upper(l.name), 3) END END,
         left(btrim(l.name), 240), l.code
    FROM public.lookups l CROSS JOIN companies c
   WHERE l.type IN ('CURRENCY', 'SalPolicy') AND coalesce(btrim(l.name), '') <> '' AND c.master_company_id IS NULL
  ON CONFLICT (company_id, kind, legacy_code) DO NOTHING;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('legacy_umiya24."SalesMst"') IS NULL OR to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  CREATE TEMP TABLE _sm ON COMMIT DROP AS
  SELECT r.entity_id AS id, to_jsonb(t) AS j FROM public.legacy_refs r JOIN legacy_umiya24."SalesMst" t ON t._row = r.legacy_row
   WHERE r.entity = 'voucher' AND r.legacy_table = 'SalesMst' AND r.legacy_db = 'UMIYA24';
  IF to_regclass('legacy_umiya20."SalesMst"') IS NOT NULL THEN
    INSERT INTO _sm SELECT r.entity_id, to_jsonb(t) FROM public.legacy_refs r JOIN legacy_umiya20."SalesMst" t ON t._row = r.legacy_row
     WHERE r.entity = 'voucher' AND r.legacy_table = 'SalesMst' AND r.legacy_db = 'UMIYA20';
  END IF;
  UPDATE vouchers v SET
    -- Supplier No (old Sal_Supplier: the mill the goods were bought from)
    mill_id = coalesce(v.mill_id, (SELECT a.id FROM accounts a WHERE a.company_id = 1 AND a.legacy_code = _sm.j->>'Sal_Supplier')),
    parcels = coalesce(v.parcels, CASE WHEN btrim(coalesce(_sm.j->>'Sal_NoParcel', '')) ~ '^[0-9]+$' THEN btrim(_sm.j->>'Sal_NoParcel')::int END),
    currency = coalesce((SELECT mv.code FROM master_values mv WHERE mv.company_id = 1 AND mv.kind = 'CURRENCY' AND mv.legacy_code = _sm.j->>'Sal_CurrencyCode'), v.currency),
    extra = coalesce(v.extra, '{}'::jsonb) || coalesce((
      SELECT jsonb_object_agg(k, btrim(val)) FROM (VALUES
        ('godownCompanyId', (SELECT p.id::text FROM persons p WHERE p.company_id = 1 AND p.role = 'GODOWN_PERSON' AND p.code = _sm.j->>'Sal_Godown')),
        ('tranDocNo', _sm.j->>'Sal_TranDocNo'),
        ('tranDocDate', to_char(left(nullif(btrim(_sm.j->>'Sal_TranDocDate'), ''), 10)::date, 'DD-MM-YYYY')),
        ('driverLicense', _sm.j->>'Sal_DriverLicenseNo'),
        ('adjBillNo', _sm.j->>'Sal_AdjBillNo'),
        ('adjBillDate', to_char(left(nullif(btrim(_sm.j->>'Sal_AdjBillDt'), ''), 10)::date, 'DD-MM-YYYY')),
        ('poNo', _sm.j->>'Sal_PONo'),
        ('haste', _sm.j->>'Sal_Haste'),
        ('parcelNo', _sm.j->>'Sal_ParceLNo'),
        ('policyId', (SELECT mv.id::text FROM master_values mv WHERE mv.company_id = 1 AND mv.kind = 'SALPOLICY' AND mv.legacy_code = _sm.j->>'Sal_InsPolicyCode'))
      ) x(k, val)
      WHERE val IS NOT NULL AND btrim(val) NOT IN ('', '0', 'Null') AND val NOT LIKE '01-01-1900%' AND NOT coalesce(v.extra, '{}'::jsonb) ? k), '{}'::jsonb)
  FROM _sm WHERE v.id = _sm.id;
END $$;
