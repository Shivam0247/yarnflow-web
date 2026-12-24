-- Sales app: a call or visit logged from the phone is a Payment Followup like one made in the ERP, with what was
-- promised and how the party was reached
ALTER TABLE payment_followups ADD COLUMN IF NOT EXISTS promised_amount numeric(14,2);
--> statement-breakpoint
ALTER TABLE payment_followups ADD COLUMN IF NOT EXISTS channel varchar(10);
--> statement-breakpoint
-- Sales app: the visits a sales person makes (order, payment or other), with where the phone was
CREATE TABLE IF NOT EXISTS sales_visits (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  entry_company_id integer,
  user_id integer NOT NULL,
  party_id integer NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  purpose varchar(10) NOT NULL,
  note text NOT NULL DEFAULT '',
  lat numeric(9,6),
  lng numeric(9,6),
  followup_id integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sales_visits_user_at ON sales_visits (company_id, user_id, at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sales_visits_party ON sales_visits (party_id);
--> statement-breakpoint
-- the day the Sales app morning summary was last sent
ALTER TABLE app_notice_state ADD COLUMN IF NOT EXISTS summary_day date;
