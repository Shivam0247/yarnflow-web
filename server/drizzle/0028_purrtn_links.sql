-- The old purchase bill line a purchase return took (old PurchaseSubMst.PurS_PurRtn_Code: the purchase return written on
-- the purchase line when it was picked from the 'Purchase Bill List'), kept in the line's extra as purRtnCode, so the list
-- leaves out what the old software had already returned. A purchase of an earlier year can be marked in the later year's
-- copy of the line only, so every old database is looked up by the line's own key (PurS_Code, PurS_Auto). Safe to run again.
DO $$
DECLARE rs text; ls text; db text;
BEGIN
  IF to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  FOR rs IN SELECT table_schema FROM information_schema.columns
             WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PurchaseSubMst' AND column_name = 'PurS_PurRtn_Code' LOOP
    db := upper(substr(rs, 8));
    FOR ls IN SELECT table_schema FROM information_schema.columns
               WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PurchaseSubMst' AND column_name = 'PurS_PurRtn_Code' LOOP
      EXECUTE format($q$
        UPDATE public.voucher_lines l
           SET extra = coalesce(l.extra, '{}'::jsonb) || jsonb_build_object('purRtnCode', btrim(u."PurS_PurRtn_Code"))
          FROM public.legacy_refs r
          JOIN %I."PurchaseSubMst" t ON r.legacy_row = t._row AND r.legacy_key = t."PurS_Code" || '#' || t._row
          JOIN %I."PurchaseSubMst" u ON u."PurS_Code" = t."PurS_Code" AND u."PurS_Auto" = t."PurS_Auto"
          JOIN %I."PurchaseMst" um ON um."Pur_Code" = u."PurS_Code" AND um."Pur_Type" IN ('PUR', 'AUTPUR')
         WHERE r.entity = 'voucher_line' AND r.legacy_db = %L AND r.legacy_table = 'PurchaseSubMst' AND r.entity_id = l.id
           AND coalesce(btrim(u."PurS_PurRtn_Code"), '') <> ''
           AND l.extra->>'purRtnCode' IS NULL
           AND EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id = l.voucher_id AND v.type = 'PURCHASE_BILL')$q$, rs, ls, ls, db);
    END LOOP;
  END LOOP;
END $$;
--> statement-breakpoint
-- The purchase line each old purchase return line was made from (old Purs_Stk_PurCode, the purchase, and the purchase line
-- carrying the return's code), as the return line's source line — where it is one line, or the n-th of the same item.
WITH r AS (
  SELECT rl.id AS rid, rv.company_id, rv.legacy_code AS rcode, rl.extra->>'stkPurCode' AS pcode, rl.item_id,
         row_number() OVER (PARTITION BY rv.id, rl.extra->>'stkPurCode', rl.item_id ORDER BY rl.line_no) AS n
    FROM public.voucher_lines rl
    JOIN public.vouchers rv ON rv.id = rl.voucher_id AND rv.type = 'PURCHASE_RETURN'
   WHERE rl.source_line_id IS NULL AND rv.legacy_code IS NOT NULL AND coalesce(rl.extra->>'stkPurCode', '') <> ''
), p AS (
  SELECT pl.id AS pid, pv.company_id, pl.extra->>'purRtnCode' AS rcode, pv.legacy_code AS pcode, pl.item_id,
         row_number() OVER (PARTITION BY pv.id, pl.extra->>'purRtnCode', pl.item_id ORDER BY pl.line_no) AS n
    FROM public.voucher_lines pl
    JOIN public.vouchers pv ON pv.id = pl.voucher_id AND pv.type = 'PURCHASE_BILL'
   WHERE pl.extra->>'purRtnCode' IS NOT NULL
), m AS (
  SELECT r.rid, p.pid FROM r JOIN p ON p.company_id = r.company_id AND p.pcode = r.pcode AND p.rcode = r.rcode
   AND p.item_id IS NOT DISTINCT FROM r.item_id AND p.n = r.n
)
UPDATE public.voucher_lines l SET source_line_id = m.pid
  FROM m
 WHERE l.id = m.rid AND l.source_line_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.voucher_lines o JOIN public.vouchers ov ON ov.id = o.voucher_id AND ov.type = 'PURCHASE_RETURN'
                    WHERE o.source_line_id = m.pid AND o.id <> l.id);
