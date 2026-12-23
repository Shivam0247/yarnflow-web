-- Sales app: which login user a sales person (Persons, role SALES) is; app orders and push delivery log
ALTER TABLE persons ADD COLUMN IF NOT EXISTS user_id integer REFERENCES users(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS persons_user ON persons (user_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS push_log (
  id serial PRIMARY KEY,
  token varchar(200) NOT NULL,
  title varchar(200),
  body text,
  data jsonb,
  status varchar(20) NOT NULL DEFAULT 'SENT',
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS push_log_created ON push_log (created_at);
