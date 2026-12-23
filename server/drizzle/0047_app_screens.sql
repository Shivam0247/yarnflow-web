-- Customer app: preferences per party and signed-in mobile (alerts, language, saved yarns)
CREATE TABLE IF NOT EXISTS portal_prefs (
  id serial PRIMARY KEY,
  account_id integer NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mobile varchar(15) NOT NULL,
  prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, mobile)
);
--> statement-breakpoint
-- KYC and party documents (GST certificate, Aadhaar, PAN, cancelled cheque, factory photo)
CREATE TABLE IF NOT EXISTS portal_files (
  id serial PRIMARY KEY,
  kyc_id integer REFERENCES portal_kyc(id) ON DELETE CASCADE,
  account_id integer REFERENCES accounts(id) ON DELETE CASCADE,
  kind varchar(40) NOT NULL,
  file_name varchar(200) NOT NULL,
  content_type varchar(100) NOT NULL,
  size integer NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_files_kyc ON portal_files (kyc_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_files_account ON portal_files (account_id);
--> statement-breakpoint
-- the KYC form's other sections (looms, native details, reference, bank, cheques, Aadhaar), kept as filled
ALTER TABLE portal_kyc ADD COLUMN IF NOT EXISTS details jsonb;
--> statement-breakpoint
ALTER TABLE portal_kyc ADD COLUMN IF NOT EXISTS draft_key varchar(64);
