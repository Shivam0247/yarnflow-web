-- Repair: the old software's grade-wise order rates (QuotationSubSMst: one row per grade with its rate,
-- and the rate-calculation parts) were attached to line 0 when the old row names no item line, but
-- YarnFlow numbers lines from 1, so 0 order lines received them. Attach them to the line named in the
-- old row, else to the order's first line. Runs only where the old data is loaded; safe to run again.
DO $$
DECLARE db text;
BEGIN
  FOREACH db IN ARRAY ARRAY['umiya20', 'umiya24'] LOOP
    IF to_regclass('legacy_' || db || '."QuotationSubSMst"') IS NULL THEN CONTINUE; END IF;
    EXECUTE format($q$
      UPDATE public.voucher_lines vl
         SET extra = coalesce(vl.extra, '{}'::jsonb) || jsonb_build_object('rateBreakup', x.rows)
        FROM (
          SELECT r.entity_id AS voucher_id,
                 CASE WHEN s.j->>'SalSS_ItemAutoNo' ~ '^\d+$' THEN (s.j->>'SalSS_ItemAutoNo')::int END AS line_no,
                 jsonb_agg(s.j ORDER BY CASE WHEN s.j->>'SalSS_AutoNo' ~ '^\d+$' THEN (s.j->>'SalSS_AutoNo')::int END) AS rows
            FROM (SELECT to_jsonb(t) - '_row' - '_sha' AS j FROM legacy_%1$s."QuotationSubSMst" t) s
            JOIN public.legacy_refs r ON r.entity = 'voucher' AND r.legacy_db = upper(%1$L)
                                     AND r.legacy_table = 'QuotationMst' AND r.legacy_key = s.j->>'SalSS_Code'
           GROUP BY 1, 2) x
       WHERE vl.voucher_id = x.voucher_id
         AND vl.line_no = coalesce(x.line_no, (SELECT min(l2.line_no) FROM public.voucher_lines l2 WHERE l2.voucher_id = x.voucher_id))
    $q$, db);
  END LOOP;
END $$;
