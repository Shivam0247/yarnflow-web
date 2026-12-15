-- The old purchase bill line a general purchase charged (old PurchaseSubMst.PurS_GenPurCode: the general purchase that
-- took the line's freight from the transpoter's 'Pending Purchase Bill List'), kept in the line's extra as genPurCode,
-- so the list leaves out what the old software had already charged. Safe to run again.
DO $$
DECLARE s text; db text;
BEGIN
  IF to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  FOR s IN SELECT table_schema FROM information_schema.columns
            WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PurchaseSubMst' AND column_name = 'PurS_GenPurCode' LOOP
    db := upper(substr(s, 8));
    EXECUTE format($q$
      UPDATE public.voucher_lines l
         SET extra = coalesce(l.extra, '{}'::jsonb) || jsonb_build_object('genPurCode', btrim(t."PurS_GenPurCode"))
        FROM public.legacy_refs r
        JOIN %I."PurchaseSubMst" t ON r.legacy_row = t._row AND r.legacy_key = t."PurS_Code" || '#' || t._row
       WHERE r.entity = 'voucher_line' AND r.legacy_db = %L AND r.legacy_table = 'PurchaseSubMst' AND r.entity_id = l.id
         AND coalesce(btrim(t."PurS_GenPurCode"), '') <> ''
         AND l.extra->>'genPurCode' IS DISTINCT FROM btrim(t."PurS_GenPurCode")$q$, s, db);
  END LOOP;
END $$;
--> statement-breakpoint
-- The party's transpoter (old PartyMst.P_Transpoter, the transpoter's party code), which the general purchase's
-- 'Pending Purchase Bill List For Selected Transpoter' goes by. Only where the party has none yet. Safe to run again.
DO $$
DECLARE s text;
BEGIN
  FOR s IN SELECT table_schema FROM information_schema.columns
            WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PartyMst' AND column_name = 'P_Transpoter' ORDER BY table_schema DESC LOOP
    EXECUTE format($q$
      UPDATE public.accounts a SET transporter_id = t.id
        FROM %I."PartyMst" p
        JOIN public.transporters t ON t.legacy_code = btrim(p."P_Transpoter")
       WHERE a.legacy_code = p."P_Code" AND t.company_id = a.company_id AND a.transporter_id IS NULL
         AND coalesce(btrim(p."P_Transpoter"), '') NOT IN ('', '0')$q$, s);
  END LOOP;
END $$;
