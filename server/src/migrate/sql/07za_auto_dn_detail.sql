-- Auto DebitNote (Interest) as the old frmAutoDebitNote: each old note (AutoDebitNoteMst) keeps what its screen was
-- saved with — Bill List On (AutoDbt_BillType), Int (%), Int Calc Days, GST (%), LPC Account, HSN Code, the T.D.S.
-- details — and each of its bill rows (AutoDebitNoteSubMst) the bill, the receipt date and the figures worked out on it
-- (Cr Days, Diff Days, Int Amt, Brokrage, Dis, Final Amt …), so the note opens again with the old values and Get Data
-- shows the rows already in a note as the old spAutoDebitNote did. The Total Taxable Amt is the posting's JvBeforeTax.
-- Safe to run again.
DO $$
DECLARE s text; db text;
BEGIN
  IF to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  FOR s IN SELECT table_schema FROM information_schema.tables
            WHERE table_schema LIKE 'legacy\_%' AND table_name = 'AutoDebitNoteSubMst' LOOP
    db := upper(substr(s, 8));
    -- the bill rows
    EXECUTE format($q$
      UPDATE public.voucher_lines l SET extra = coalesce(l.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
          'billId', (SELECT b.entity_id FROM public.legacy_refs b WHERE b.legacy_db = %L AND b.legacy_table = 'SalesMst'
                       AND b.legacy_key = d."AutoDbtS_BillCode" AND b.entity IN ('voucher', 'voucher_copy') ORDER BY (b.entity = 'voucher') DESC LIMIT 1),
          'billNo', nullif(btrim(d."AutoDbtS_BillNo"), ''),
          'billDate', CASE WHEN d."AutoDbtS_BillDt" ~ '^\d{4}-\d{2}-\d{2}' THEN left(d."AutoDbtS_BillDt", 10) END,
          'recDate', CASE WHEN d."AutoDbtS_RecDate" ~ '^\d{4}-\d{2}-\d{2}' THEN left(d."AutoDbtS_RecDate", 10) END,
          'netAmt', nullif(d."AutoDbtS_SalNetAmt", ''), 'recAmt', nullif(d."AutoDbtS_RecAmt", ''),
          'crDays', nullif(d."AutoDbtS_CrDays", ''), 'billCrDays', nullif(d."AutoDbtS_BillCrDays", ''), 'diffDays', nullif(d."AutoDbtS_DiffDays", ''),
          'intAmt', nullif(d."AutoDbtS_IntAmt", ''), 'brkPer', nullif(d."AutoDbtS_BrkPer", ''), 'brkAmt', nullif(d."AutoDbtS_BrkAmt", ''),
          'disPer', nullif(d."AutoDbtS_DisPer", ''), 'disAmt', nullif(d."AutoDbtS_DisPer_Amt", ''), 'finalAmt', nullif(d."AutoDbtS_FinalAmt", ''),
          'retAmt', nullif(d."AutoDbtS_SalRtn", ''),
          'retDate', CASE WHEN d."AutoDbtS_SalRtnDT" ~ '^\d{4}-\d{2}-\d{2}' THEN left(d."AutoDbtS_SalRtnDT", 10) END,
          'ftype', nullif(btrim(d."AutoDbtS_Ftype"), ''),
          'brokerId', (SELECT p.id FROM public.persons p JOIN public.vouchers n ON n.id = l.voucher_id JOIN public.companies c ON c.id = n.company_id
                        WHERE p.company_id = coalesce(c.master_company_id, c.id) AND p.code = d."AutoDbtS_Broker" AND p.role = 'BROKER' LIMIT 1),
          'collPersonId', (SELECT p.id FROM public.persons p JOIN public.vouchers n ON n.id = l.voucher_id JOIN public.companies c ON c.id = n.company_id
                        WHERE p.company_id = coalesce(c.master_company_id, c.id) AND p.code = d."AutoDbtS_CollPer" LIMIT 1)))
        FROM public.legacy_refs r JOIN %I."AutoDebitNoteSubMst" d ON d._row = r.legacy_row
       WHERE r.entity = 'voucher_line' AND r.legacy_db = %L AND r.legacy_table = 'AutoDebitNoteSubMst' AND r.entity_id = l.id
         AND (l.extra IS NULL OR NOT l.extra ? 'recAmt')$q$, db, s, db);
  END LOOP;
  FOR s IN SELECT table_schema FROM information_schema.tables
            WHERE table_schema LIKE 'legacy\_%' AND table_name = 'AutoDebitNoteMst' LOOP
    db := upper(substr(s, 8));
    -- the header
    EXECUTE format($q$
      UPDATE public.vouchers v SET extra = coalesce(v.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
          'billType', coalesce(nullif(btrim(m."AutoDbt_BillType"), ''), '0'),
          'intPer', nullif(m."AutoDbt_IntPer", ''), 'intDays', nullif(m."AutoDbt_IntDays", ''), 'gstPct', nullif(m."AutoDbt_GSTPer", ''),
          'hsn', nullif(btrim(m."AutoDbt_HsnCode"), ''),
          'lpcAccountId', (SELECT a.id::text FROM public.accounts a JOIN public.companies c ON c.id = v.company_id
                            WHERE a.company_id = coalesce(c.master_company_id, c.id) AND a.legacy_code = m."AutoDbt_LpcCode" LIMIT 1),
          'provisional', CASE WHEN btrim(coalesce(m."AutoDbt_IsProvisionalDebitNt", '')) IN ('1', 'True', 'true') THEN 'Yes' END,
          'autoNote', 'Yes'))
        FROM public.legacy_refs r JOIN %I."AutoDebitNoteMst" m ON m._row = r.legacy_row
       WHERE r.entity = 'voucher' AND r.legacy_db = %L AND r.legacy_table = 'AutoDebitNoteMst' AND r.entity_id = v.id
         AND v.type::text = 'INTEREST_DEBIT_NOTE' AND (v.extra IS NULL OR NOT v.extra ? 'intPer')$q$, s, db);
  END LOOP;
  -- the Total Taxable Amt and the T.D.S. details as the posting (the DEBIT_NOTE of the same old JV code) keeps them
  UPDATE public.vouchers i SET taxable_amount = coalesce(nullif(d.extra->>'beforeTax', '')::numeric, i.taxable_amount),
         extra = coalesce(i.extra, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('beforeTax', d.extra->>'beforeTax',
           'tdsAmt', d.extra->>'tdsAmt', 'tdsAccountId', d.extra->>'tdsAccountId', 'tdsAccount', d.extra->>'tdsAccount',
           'tdsSection', d.extra->>'tdsSection', 'tdsPct', d.extra->>'tdsPct', 'remark', nullif(btrim(d.remark), '')))
    FROM public.vouchers d
   WHERE i.type::text = 'INTEREST_DEBIT_NOTE' AND d.type::text = 'DEBIT_NOTE' AND d.company_id = i.company_id
     AND d.ledger_period = i.ledger_period AND d.legacy_code IS NOT NULL AND i.legacy_code = split_part(d.legacy_code, '/', 1)
     AND (i.extra IS NULL OR NOT i.extra ? 'beforeTax');
END $$;
