-- The e-way bill screen (old FrmMultipleEwayBill): the distance between two pincodes (old PincodeMst, kept by its
-- Update Master Info and read for Ship KM), and the transpoter's pincode and GST no (old PartyMst of the TranParty).
CREATE TABLE IF NOT EXISTS public.pincode_km (
  from_pin varchar(10) NOT NULL,
  to_pin varchar(10) NOT NULL,
  km integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (from_pin, to_pin)
);
--> statement-breakpoint
DO $$
DECLARE s text;
BEGIN
  FOR s IN SELECT table_schema FROM information_schema.tables WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PincodeMst' ORDER BY table_schema DESC LOOP
    EXECUTE format($q$
      INSERT INTO public.pincode_km (from_pin, to_pin, km)
      SELECT DISTINCT ON (btrim(p."FromPinCode"), btrim(p."ToPinCode")) btrim(p."FromPinCode"), btrim(p."ToPinCode"), round(coalesce(nullif(btrim(p."KM"), ''), '0')::numeric)::int
        FROM %I."PincodeMst" p
       WHERE btrim(coalesce(p."FromPinCode", '')) ~ '^[0-9]{6}$' AND btrim(coalesce(p."ToPinCode", '')) ~ '^[0-9]{6}$'
         AND btrim(coalesce(p."KM", '')) ~ '^[0-9]+(\.[0-9]+)?$'
      ON CONFLICT DO NOTHING$q$, s);
  END LOOP;
END $$;
--> statement-breakpoint
DO $$
DECLARE s text;
BEGIN
  FOR s IN SELECT table_schema FROM information_schema.columns WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PartyMst' AND column_name = 'P_PINCODE' ORDER BY table_schema DESC LOOP
    EXECUTE format($q$
      UPDATE public.transporters t
         SET extra = coalesce(t.extra, '{}'::jsonb) || jsonb_build_object('pincode', btrim(p."P_PINCODE"))
        FROM %I."PartyMst" p
       WHERE p."P_Code" = t.legacy_code AND btrim(coalesce(p."P_PINCODE", '')) ~ '^[0-9]{6}$' AND t.extra->>'pincode' IS NULL$q$, s);
  END LOOP;
END $$;
