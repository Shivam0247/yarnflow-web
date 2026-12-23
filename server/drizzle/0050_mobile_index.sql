-- Sign-in by mobile number without reading every party: the numbers of a firm (Party Master mobile, office tel., the old
-- office mobile kept in extra) and of a party group, each in a GIN index. Every app lookup asks "array @> {number}".
-- firm_mobiles only reads its three arguments with text functions, so it is immutable (as mobiles_of)
CREATE OR REPLACE FUNCTION firm_mobiles(mobile text, phone text, extra jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT mobiles_of(concat_ws(' , ', mobile, phone, extra->>'P_OMobile', extra->>'P_Mobile', extra->'_contact'->>'P_OMobile'))
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION party_mobiles(a accounts) RETURNS text[] LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT firm_mobiles(a.mobile, a.phone, a.extra)
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS accounts_firm_mobiles ON accounts USING gin (firm_mobiles(mobile, phone, extra)) WHERE kind = 'CUSTOMER';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS persons_phone_mobiles ON persons USING gin (mobiles_of(phone)) WHERE role = 'PARTY_GROUP';
--> statement-breakpoint
-- a party group's firms (sign-in of a group, group screens)
CREATE INDEX IF NOT EXISTS accounts_party_group ON accounts (party_group_id) WHERE party_group_id IS NOT NULL;
