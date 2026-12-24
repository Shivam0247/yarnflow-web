-- Phone app sign-ins that stay signed in: a short access token (15 minutes) and a refresh token kept on the phone.
-- Only a hash of the refresh token is stored. Each refresh gives a new token and retires the old one (same family);
-- a retired token used again (copied from the phone) ends the whole family. Signing out ends it at once.
CREATE TABLE IF NOT EXISTS app_sessions (
  id bigserial PRIMARY KEY,
  app text NOT NULL CHECK (app IN ('customer', 'sales')),
  user_id integer REFERENCES users(id) ON DELETE CASCADE,
  mobile text,
  family uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  rotated_at timestamptz,
  replaced_by bigint,
  revoked_at timestamptz,
  revoke_reason text,
  device text,
  CHECK ((app = 'sales' AND user_id IS NOT NULL) OR (app = 'customer' AND mobile IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS app_sessions_family ON app_sessions (family);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS app_sessions_user ON app_sessions (user_id) WHERE revoked_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS app_sessions_mobile ON app_sessions (mobile) WHERE revoked_at IS NULL;
--> statement-breakpoint
-- the Sales app signs in with a code too: the codes of the two apps are kept apart
ALTER TABLE portal_otps ADD COLUMN IF NOT EXISTS app text NOT NULL DEFAULT 'customer';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS portal_otps_app_mobile ON portal_otps (app, mobile, created_at);
