-- orders (and a few purchase bills) of the old software kept no total quantity / boxes in the header: as a document made
-- here, the header is the sum of its lines
UPDATE vouchers v SET total_qty = t.q, total_pcs = CASE WHEN coalesce(v.total_pcs, 0) = 0 THEN t.p ELSE v.total_pcs END
FROM (SELECT voucher_id, sum(qty) q, sum(coalesce(pcs, 0)) p FROM voucher_lines GROUP BY voucher_id) t
WHERE t.voucher_id = v.id AND v.type IN ('SALES_ORDER', 'PURCHASE_ORDER', 'PURCHASE_BILL') AND coalesce(v.total_qty, 0) = 0 AND t.q <> 0;
