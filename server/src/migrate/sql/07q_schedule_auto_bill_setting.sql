-- A dispatch schedule makes its sale bill at save only when its book says so, as the old book setting
-- Bok_DispBaseSale_AutoReq (off on every old schedule book: the bill is made in Sale Bill from the pending challan
-- list). Kept on the book as extra.autoSaleBill. Safe to run again.
UPDATE books
   SET extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('autoSaleBill',
         coalesce(extra->>'Bok_DispBaseSale_AutoReq', '0') IN ('1', 'True', 'true'))
 WHERE voucher_type = 'DISPATCH_SCHEDULE' AND NOT coalesce(extra, '{}'::jsonb) ? 'autoSaleBill';
