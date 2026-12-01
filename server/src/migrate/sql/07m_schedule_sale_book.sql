-- Same as drizzle/0018 for a fresh import (the migration runs before the data is there):
-- Dispatch schedule as the old software:
-- 1. a schedule line can name the purchase bill line whose stock it takes (Purchase Id / Pur Inv No / Challan),
--    so new schedules lower that purchase's pending stock;
-- 2. each schedule book knows the sale book its sale bill is made in (old Bok_DispBaseSale_SlBkCode). The old
--    setting itself did not come over with the data, so it is taken from the sale bills the old software made from
--    each book's schedules (e.g. DISPATCH SCHEDULE -> YARN SALES TAX A/C (UMIYA)). Safe to run again.
ALTER TABLE public.voucher_lines ADD COLUMN IF NOT EXISTS stock_line_id integer;
CREATE INDEX IF NOT EXISTS vline_stock ON public.voucher_lines (stock_line_id);

WITH used AS (
  SELECT d.book_id AS ds_book, s.book_id AS sale_book, count(*) AS n
    FROM public.vouchers s
    JOIN public.voucher_lines sl ON sl.voucher_id = s.id
    JOIN public.voucher_lines dl ON dl.id = sl.source_line_id
    JOIN public.vouchers d ON d.id = dl.voucher_id AND d.type = 'DISPATCH_SCHEDULE'
   WHERE s.type = 'SALE_BILL' AND s.status <> 'CANCELLED'
   GROUP BY 1, 2
), best AS (
  SELECT DISTINCT ON (ds_book) ds_book, sale_book FROM used ORDER BY ds_book, n DESC
)
UPDATE public.books b
   SET extra = coalesce(b.extra, '{}'::jsonb) || jsonb_build_object('autoSaleBookId', best.sale_book)
  FROM best
 WHERE b.id = best.ds_book AND NOT coalesce(b.extra, '{}'::jsonb) ? 'autoSaleBookId';

-- old schedules and bills point at their order by the old order code: look them up quickly for the pending order list
CREATE INDEX IF NOT EXISTS vline_order_code ON public.voucher_lines ((extra->>'orderCode')) WHERE extra ? 'orderCode';
-- … and the purchase they took stock from, by the old purchase code
CREATE INDEX IF NOT EXISTS vline_pur_code ON public.voucher_lines ((extra->>'purCode')) WHERE extra ? 'purCode';
CREATE INDEX IF NOT EXISTS vline_stk_pur_code ON public.voucher_lines ((extra->>'stkPurCode')) WHERE extra ? 'stkPurCode';
