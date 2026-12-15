-- Old orders not approved (QuotationMst.Sal_ApproveQuatation 0 — HOLD in the old software, left out of the dispatch
-- schedule's pending orders) wait for Sales / Purchase Order Apporval here too; the approved ones keep their approval
-- date (Sal_ApproveDt). Only open orders change status. Safe to run again.
DO $$
DECLARE s text; db text;
BEGIN
  IF to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  FOR s IN SELECT table_schema FROM information_schema.columns
            WHERE table_schema LIKE 'legacy\_%' AND table_name = 'QuotationMst' AND column_name = 'Sal_ApproveQuatation' LOOP
    db := upper(substr(s, 8));
    EXECUTE format($q$
      UPDATE public.vouchers v SET status = 'PENDING_APPROVAL'
        FROM public.legacy_refs r JOIN %I."QuotationMst" q ON q._row = r.legacy_row
       WHERE r.entity = 'voucher' AND r.legacy_db = %L AND r.legacy_table = 'QuotationMst' AND r.entity_id = v.id
         AND v.type::text IN ('SALES_ORDER', 'PURCHASE_ORDER') AND v.status::text = 'OPEN'
         AND coalesce(btrim(q."Sal_ApproveQuatation"), '0') IN ('0', 'False', 'false', '')$q$, s, db);
    EXECUTE format($q$
      UPDATE public.vouchers v SET approved_at = q."Sal_ApproveDt"::timestamp
        FROM public.legacy_refs r JOIN %I."QuotationMst" q ON q._row = r.legacy_row
       WHERE r.entity = 'voucher' AND r.legacy_db = %L AND r.legacy_table = 'QuotationMst' AND r.entity_id = v.id
         AND v.approved_at IS NULL AND btrim(coalesce(q."Sal_ApproveQuatation", '')) IN ('1', 'True', 'true')
         AND q."Sal_ApproveDt" ~ '^\d{4}-\d{2}-\d{2}'$q$, s, db);
  END LOOP;
END $$;
