-- Pending Bill Adjustment as the old FrmPendingAdjustment (PendingAdjustmentMst / SubMst, adjustment type OTHERBILL):
--  1. each entry keeps its Type, Based On, the adjusted Bill Nos, Remark and Cost Center (old Oth_Type, Oth_BasedOn, Oth_AdBillNo,
--     Oth_Rmk, Oth_CostCenterCode);
--  2. the old software also wrote each adjusted bill into JVBillAdustMst (JVS_Type OTHERBILL); that row is the same fact
--     as the PendingAdjustmentSubMst row (kept as the PENDING allocation), so the copy taken as a journal adjustment of
--     the note onto the entry is dropped;
--  3. a pending adjustment of the journal copy of an auto interest debit note goes to its bill (the interest note), as
--     the other adjustments of that copy did (0025);
--  4. a debit note freed by 2 is a bill of its own with its amount (JV_Amt), as 0025 gives the other notes — in the old
--     outstanding the note is a bill and the OTHERBILL adjustment settles it.
--     Safe to run again.
DO $$
DECLARE s text; db text;
BEGIN
  IF to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  FOR s IN SELECT table_schema FROM information_schema.tables WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PendingAdjustmentMst' ORDER BY table_schema LOOP
    db := upper(substr(s, 8));
    EXECUTE format($q$
      UPDATE public.vouchers v SET extra = coalesce(v.extra, '{}'::jsonb) || jsonb_build_object('adjType', btrim(coalesce(m."Oth_Type", '')),
               'basedOn', btrim(coalesce(m."Oth_BasedOn", '')), 'adjBillNo', btrim(coalesce(m."Oth_AdBillNo", ''))),
             remark = coalesce(nullif(btrim(coalesce(m."Oth_Rmk", '')), ''), v.remark),
             cost_center_id = coalesce(v.cost_center_id, (SELECT c.id FROM public.cost_centers c WHERE c.company_id = 1 AND c.legacy_code = btrim(m."Oth_CostCenterCode") LIMIT 1))
        FROM public.legacy_refs r JOIN %I."PendingAdjustmentMst" m ON m._row = r.legacy_row
       WHERE r.entity = 'voucher' AND r.legacy_db = %L AND r.legacy_table = 'PendingAdjustmentMst' AND r.entity_id = v.id
         AND v.type::text = 'PENDING_ADJUSTMENT'$q$, s, db);
  END LOOP;
END $$;

DELETE FROM bill_allocations a USING vouchers p
 WHERE p.id = a.bill_id AND p.type::text = 'PENDING_ADJUSTMENT' AND a.kind = 'JOURNAL';

UPDATE bill_allocations a SET bill_id = i.id
  FROM vouchers d JOIN vouchers i ON i.company_id = d.company_id AND i.type::text = 'INTEREST_DEBIT_NOTE'
       AND i.legacy_code = split_part(d.legacy_code, '/', 1) AND i.ledger_period = d.ledger_period
 WHERE a.bill_id = d.id AND a.kind = 'PENDING' AND d.type::text = 'DEBIT_NOTE' AND d.legacy_code IS NOT NULL;

CREATE TEMP TABLE pa_rjv AS
  SELECT DISTINCT r.company_id AS c, r.ledger_period AS p, d->>'Rec_JV' AS code
  FROM vouchers r, jsonb_array_elements(r.extra->'deductions') d
  WHERE r.type::text IN ('RECEIPT', 'PAYMENT', 'RECEIPT_RETURN', 'PAYMENT_RETURN') AND jsonb_typeof(r.extra->'deductions') = 'array';

UPDATE vouchers v SET net_amount = v.amount
  FROM accounts p
  WHERE p.id = v.party_id AND v.type::text = 'DEBIT_NOTE' AND v.extra->>'jvFormat' = '1' AND v.net_amount = 0 AND coalesce(v.amount, 0) <> 0
    AND p.kind <> 'SUPPLIER'
    AND v.extra->>'fromVoucherId' IS NULL
    AND coalesce(v.extra->>'autoNote', '') <> 'Yes'
    AND EXISTS (SELECT 1 FROM bill_allocations b WHERE b.bill_id = v.id AND b.kind = 'PENDING')
    AND NOT EXISTS (SELECT 1 FROM vouchers i WHERE i.company_id = v.company_id AND i.type::text = 'INTEREST_DEBIT_NOTE'
                    AND i.legacy_code = split_part(v.legacy_code, '/', 1) AND i.ledger_period = v.ledger_period)
    AND NOT EXISTS (SELECT 1 FROM bill_allocations b WHERE b.voucher_id = v.id AND b.bill_id <> v.id)
    AND NOT EXISTS (SELECT 1 FROM pa_rjv t WHERE t.c = v.company_id AND t.p = v.ledger_period AND t.code = split_part(v.legacy_code, '/', 1));

DROP TABLE pa_rjv;
