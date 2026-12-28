-- The old ValuesMst setting 50 "Sales Lock Qty?" (on, 50 kg in the books brought over): a dispatch schedule may go up
-- to this many kg over what its Yarn order has pending (an admin is not held). Kept on each main company.
UPDATE companies SET extra = coalesce(extra, '{}'::jsonb) || '{"saleLockQty": 50}'::jsonb
 WHERE master_company_id IS NULL AND legacy_code IS NOT NULL
   AND NOT (coalesce(extra, '{}'::jsonb) ? 'saleLockQty');
