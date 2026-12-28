-- The old ValuesMst settings 23 / 24 "Purchase / Sales Soda Auto Close Qty" (on, 50 kg in the books brought over): an
-- order line with this many kg or fewer left after a dispatch / bill closes by itself. Kept on each main company.
UPDATE companies SET extra = coalesce(extra, '{}'::jsonb) || '{"saleAutoCloseQty": 50, "purAutoCloseQty": 50}'::jsonb
 WHERE master_company_id IS NULL AND legacy_code IS NOT NULL
   AND NOT (coalesce(extra, '{}'::jsonb) ? 'saleAutoCloseQty');
