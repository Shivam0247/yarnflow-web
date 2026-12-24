-- what the customers with the app were told of (a bill, its dispatch, a payment, a due date), so each is told once
CREATE TABLE IF NOT EXISTS app_notices (
  voucher_id integer NOT NULL,
  kind text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (voucher_id, kind)
);
--> statement-breakpoint
-- from when on: documents saved before the notices began are never told (no flood of old bills on the first run)
CREATE TABLE IF NOT EXISTS app_notice_state (id integer PRIMARY KEY, since timestamptz NOT NULL, overdue_day date);
