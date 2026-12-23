-- Customer app and Sales app: login codes, new-customer (KYC) requests, monthly sales targets, phones for notifications
CREATE TABLE IF NOT EXISTS portal_otps (
  id serial PRIMARY KEY,
  mobile varchar(15) NOT NULL,
  code_hash varchar(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  used_at timestamptz,
  ip varchar(60),
  created_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_otps_mobile ON portal_otps (mobile, created_at);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_kyc (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  firm_name varchar(160) NOT NULL,
  gstin varchar(15),
  pan varchar(10),
  contact_person varchar(120),
  mobile varchar(15) NOT NULL,
  email varchar(160),
  address1 text,
  city varchar(80),
  state varchar(60),
  pincode varchar(10),
  business_type varchar(60),
  monthly_kg integer,
  referred_by varchar(120),
  status varchar(12) NOT NULL DEFAULT 'PENDING',
  account_id integer REFERENCES accounts(id) ON DELETE SET NULL,
  note text,
  decided_by_id integer REFERENCES users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sales_targets (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month varchar(7) NOT NULL,
  target_kg numeric(14,3) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id, month)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS push_tokens (
  id serial PRIMARY KEY,
  token varchar(200) NOT NULL UNIQUE,
  app varchar(10) NOT NULL,
  user_id integer REFERENCES users(id) ON DELETE CASCADE,
  mobile varchar(15),
  platform varchar(10),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS push_tokens_user ON push_tokens (user_id);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS push_tokens_mobile ON push_tokens (mobile);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS accounts_mobile10 ON accounts (right(regexp_replace(coalesce(mobile, ''), '\D', '', 'g'), 10));
