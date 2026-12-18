-- Speed of the trading stock / pending order reports (Required Stock, Sold-Unsold, Order Status): vouchers by type,
-- purchase-order codes on lines, and planner statistics on the jsonb flags those reports filter on.
CREATE INDEX IF NOT EXISTS voucher_kind ON vouchers (type, company_id);
CREATE INDEX IF NOT EXISTS vline_po_code ON voucher_lines ((extra->>'poCode')) WHERE extra ? 'poCode';
CREATE STATISTICS IF NOT EXISTS vl_flags_stats ON (extra->>'lock'), (extra->>'stockClear'), (extra->>'grnCode'), (coalesce(extra->>'purType', 'PUR')) FROM voucher_lines;
CREATE STATISTICS IF NOT EXISTS vl_status_stats ON (extra->>'st24'), line_status FROM voucher_lines;
ANALYZE vouchers;
ANALYZE voucher_lines;
