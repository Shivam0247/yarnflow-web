-- Mobile numbers as they are typed in the party master / party group (old PartyMst.P_Mobile, Party_ContactMst.P_OMobile,
-- P_OTel, BrokerMst.Brk_Phone): "98250 47312", "+91-98250-47312", "9825047312 / 9879011223", "98250 47312 98790 11223".
-- Gives every 10-digit Indian mobile in the text (landlines and junk are left out), for the apps' sign-in and notices.
CREATE OR REPLACE FUNCTION mobiles_of(t text) RETURNS text[] LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  WITH tok AS (
    SELECT x FROM regexp_split_to_table(regexp_replace(coalesce(t, ''), '[[:space:]().-]', '', 'g'), '[^0-9]+') AS x WHERE x <> ''
  ), m AS (
    SELECT CASE WHEN length(x) = 10 THEN x
                WHEN length(x) = 11 AND left(x, 1) = '0' THEN right(x, 10)
                WHEN length(x) = 12 AND left(x, 2) = '91' THEN right(x, 10)
                WHEN length(x) = 13 AND left(x, 3) = '091' THEN right(x, 10) END AS n FROM tok
    UNION ALL SELECT substr(x, 1, 10) FROM tok WHERE length(x) = 20
    UNION ALL SELECT substr(x, 11, 10) FROM tok WHERE length(x) = 20
  )
  SELECT coalesce(array_agg(DISTINCT n ORDER BY n), '{}') FROM m WHERE n ~ '^[6-9][0-9]{9}$'
$$;
--> statement-breakpoint
-- every number a firm can sign in with: its mobile, office mobile (WhatsApp), office tel. if it is a mobile
CREATE OR REPLACE FUNCTION party_mobiles(a accounts) RETURNS text[] LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT mobiles_of(concat_ws(' , ', a.mobile, a.phone, a.extra->>'P_OMobile', a.extra->>'P_Mobile', a.extra->'_contact'->>'P_OMobile'))
$$;
