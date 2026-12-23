-- Daily Rate List: the day's selling rate (and floor) of each item / brand / grade, published to the Customer and Sales apps
CREATE TABLE IF NOT EXISTS daily_rates (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  date date NOT NULL,
  item_id integer NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  brand_id integer REFERENCES brands(id) ON DELETE CASCADE,
  grade varchar(40),
  rate numeric(14,2) NOT NULL,
  min_rate numeric(14,2),
  remark varchar(200),
  updated_by_id integer REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS daily_rates_key ON daily_rates (company_id, date, item_id, coalesce(brand_id, 0), coalesce(grade, ''));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS daily_rates_item ON daily_rates (company_id, item_id, date);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS daily_rate_lists (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  date date NOT NULL,
  note text,
  published_at timestamptz,
  published_by_id integer REFERENCES users(id),
  UNIQUE (company_id, date)
);
