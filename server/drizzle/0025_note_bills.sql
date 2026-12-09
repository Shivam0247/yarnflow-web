-- Debit notes kept in the old journal form (old JVMst DBNT) are bills of their customer, as in the old software (a bank
-- receipt adjusts against a DBNT — 23,493 times in UMIYA24 — and its outstanding counts it):
--  1. an old auto interest debit note is kept twice (the AutoDebitNoteMst bill and its JVMst posting): what was
--     adjusted on the posting copy goes to the bill copy, so the bill is settled once;
--  2. the other ones carry their amount (JV_Amt) as the bill amount, except the notes a receipt / payment made from
--     its Add/Less and the notes that adjust bills themselves (they settle the bills they were made for).
--     Safe to run again.
--> statement-breakpoint
CREATE TEMP TABLE nb_twin AS
  SELECT d.id AS did, i.id AS iid FROM vouchers d
  JOIN vouchers i ON i.company_id = d.company_id AND i.type::text = 'INTEREST_DEBIT_NOTE' AND i.legacy_code = split_part(d.legacy_code, '/', 1) AND i.ledger_period = d.ledger_period
  WHERE d.type::text = 'DEBIT_NOTE' AND d.legacy_code IS NOT NULL;
--> statement-breakpoint
UPDATE bill_allocations b SET bill_id = t.iid FROM nb_twin t WHERE b.bill_id = t.did;
--> statement-breakpoint
CREATE TEMP TABLE nb_rjv AS
  SELECT DISTINCT r.company_id AS c, r.ledger_period AS p, d->>'Rec_JV' AS code
  FROM vouchers r, jsonb_array_elements(r.extra->'deductions') d
  WHERE r.type::text IN ('RECEIPT', 'PAYMENT', 'RECEIPT_RETURN', 'PAYMENT_RETURN') AND jsonb_typeof(r.extra->'deductions') = 'array';
--> statement-breakpoint
UPDATE vouchers v SET net_amount = v.amount
  FROM accounts p
  WHERE p.id = v.party_id AND v.type::text = 'DEBIT_NOTE' AND v.extra->>'jvFormat' = '1' AND v.net_amount = 0 AND coalesce(v.amount, 0) <> 0
    AND p.kind <> 'SUPPLIER'
    AND v.extra->>'fromVoucherId' IS NULL
    AND NOT EXISTS (SELECT 1 FROM nb_twin t WHERE t.did = v.id)
    -- a note that itself adjusts bills (journal "Adjustment details") is not a bill of its own
    AND NOT EXISTS (SELECT 1 FROM bill_allocations b WHERE b.voucher_id = v.id AND b.bill_id <> v.id)
    AND NOT EXISTS (SELECT 1 FROM nb_rjv t WHERE t.c = v.company_id AND t.p = v.ledger_period AND t.code = split_part(v.legacy_code, '/', 1));
