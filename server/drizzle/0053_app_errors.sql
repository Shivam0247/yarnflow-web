-- errors the Customer / Sales apps meet on a phone (a crash, a screen that failed to draw), for the office to see in
-- the ERP (Tools › App errors) with the app version, phone and screen: no outside crash service needed
CREATE TABLE IF NOT EXISTS app_errors (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  app text NOT NULL,
  version text,
  platform text,
  device text,
  screen text,
  message text NOT NULL,
  stack text,
  fatal boolean NOT NULL DEFAULT false,
  who text,
  ip text,
  times integer NOT NULL DEFAULT 1,
  last_at timestamptz NOT NULL DEFAULT now(),
  sig text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS app_errors_sig_day ON app_errors (sig, ((at at time zone 'Asia/Kolkata')::date));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS app_errors_at ON app_errors (last_at DESC);
