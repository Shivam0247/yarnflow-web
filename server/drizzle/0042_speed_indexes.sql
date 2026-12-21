-- speed: the dashboard, approvals and order screens filter vouchers by company + type + date (any year), by
-- approval / e-way bill status and by IRN; none of those had an index on the 1.8M vouchers
CREATE INDEX IF NOT EXISTS vouchers_co_type_date ON vouchers (company_id, type, date) INCLUDE (net_amount, amount, total_qty, total_pcs);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS vouchers_approval ON vouchers (company_id, date) WHERE status IN ('PENDING_APPROVAL','REJECTED');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS vouchers_ewb_pending ON vouchers (company_id) WHERE ewb_status IN ('PENDING','PARTB_PENDING');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS vouchers_irn ON vouchers (company_id, fy_id) WHERE irn IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS vouchers_open_orders ON vouchers (company_id, type) WHERE status IN ('OPEN','PARTIAL');
