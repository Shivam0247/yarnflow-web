-- Orders whose rate already included GST (the old order book setting Bok_SaleRateExReq / item group IG_IsIncludeTax):
-- the old software took the tax out of qty × rate. Mark them so YarnFlow recalculates them the same way.
UPDATE public.vouchers v
   SET extra = coalesce(v.extra, '{}'::jsonb) || jsonb_build_object('rateInclTax', '1')
  FROM (SELECT l.voucher_id,
               sum(l.qty * l.rate * (1 - coalesce(l.disc_pct, 0) / 100) * (1 + coalesce(l.freight_pct, 0) / 100)) AS gross,
               sum(coalesce(l.cgst_amount, 0) + coalesce(l.sgst_amount, 0) + coalesce(l.igst_amount, 0)) AS tax
          FROM public.voucher_lines l
          JOIN public.vouchers o ON o.id = l.voucher_id AND o.type IN ('SALES_ORDER', 'PURCHASE_ORDER')
         GROUP BY l.voucher_id) x
 WHERE v.id = x.voucher_id
   AND x.tax > 0.5
   AND abs(v.net_amount - coalesce(v.add_less, 0) - x.gross) <= 1
   AND abs(v.net_amount - coalesce(v.add_less, 0) - (x.gross + x.tax)) > 1
   AND NOT coalesce(v.extra, '{}'::jsonb) ? 'rateInclTax';
SELECT mig.note('orders with GST-inclusive rates marked');
