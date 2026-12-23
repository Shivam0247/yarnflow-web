-- Customer app group login: a party group (old Mistry) is one owner with several firms, and any number of the group
-- (its phone, or a number on one of its firms) signs in to all its firms. Some old "groups" are only buckets
-- (DEALER PARTY with thousands of firms, ".", DIRECT, RED ALERT): those are marked "not one owner" and their firms sign
-- in firm by firm. The office can change the mark in Party Group Master (Not one owner (no group login)).
CREATE OR REPLACE FUNCTION is_app_group(g persons) RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT g.id IS NOT NULL AND g.role = 'PARTY_GROUP' AND lower(coalesce(g.extra->>'App_NotGroup', '')) NOT IN ('1', 'true', 'y', 'yes')
$$;
--> statement-breakpoint
UPDATE persons SET extra = coalesce(extra, '{}'::jsonb) || '{"App_NotGroup": "1"}'::jsonb
WHERE role = 'PARTY_GROUP' AND (upper(btrim(name)) IN ('DEALER PARTY', 'DIRECT', 'RED ALERT (CHITAR GROUP)') OR btrim(name) ~ '^[[:punct:][:space:]]*$');
