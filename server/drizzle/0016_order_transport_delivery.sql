-- Repair of the old orders (QuotationMst): the old order screen keeps Transportation in Sal_DeleVedBy and the
-- Delivery Party in Sal_NoService. The import read Sal_DeleVedBy as the delivery party, so orders that named a
-- transport got that transport as their delivery party and no transporter. Put both back where they belong
-- (only on orders still carrying the wrong value), and bring over the two order fields that were not imported:
-- the brokerage Rs (%) (Sal_BrkPerRate), the Party Group chosen on the order (Sal_Mistry) and the order Terms
-- (delivery, payment, dispatch, conditions, other).
-- Runs only where the old data is loaded; safe to run again.
DO $$
DECLARE db text;
BEGIN
  FOREACH db IN ARRAY ARRAY['umiya20', 'umiya24'] LOOP
    IF to_regclass('legacy_' || db || '."QuotationMst"') IS NULL THEN CONTINUE; END IF;
    EXECUTE format($q$
      WITH q AS (
        SELECT r.entity_id AS id, v.company_id,
               nullif(trim(t."Sal_DeleVedBy"), '') AS trans, nullif(trim(t."Sal_NoService"), '') AS dly
          FROM legacy_%1$s."QuotationMst" t
          JOIN public.legacy_refs r ON r.entity = 'voucher' AND r.legacy_db = upper(%1$L)
                                   AND r.legacy_table = 'QuotationMst' AND r.legacy_key = t."Sal_Code"
          JOIN public.vouchers v ON v.id = r.entity_id
         WHERE nullif(trim(t."Sal_DeleVedBy"), '') IS NOT NULL)
      UPDATE public.vouchers v
         SET transporter_id = coalesce(v.transporter_id,
               (SELECT tr.id FROM public.transporters tr WHERE tr.legacy_code = q.trans AND tr.company_id = 1 LIMIT 1)),
             delivery_party_id = (SELECT a.id FROM public.accounts a WHERE a.legacy_code = q.dly AND a.company_id = 1 LIMIT 1)
        FROM q
       WHERE v.id = q.id
         AND v.delivery_party_id IS NOT DISTINCT FROM (SELECT a.id FROM public.accounts a WHERE a.legacy_code = q.trans AND a.company_id = 1 LIMIT 1)
    $q$, db);
    EXECUTE format($q$
      UPDATE public.vouchers v
         SET extra = coalesce(v.extra, '{}'::jsonb) || jsonb_build_object('brokeragePct', trim(t."Sal_BrkPerRate"))
        FROM legacy_%1$s."QuotationMst" t
        JOIN public.legacy_refs r ON r.entity = 'voucher' AND r.legacy_db = upper(%1$L)
                                 AND r.legacy_table = 'QuotationMst' AND r.legacy_key = t."Sal_Code"
       WHERE v.id = r.entity_id AND t."Sal_BrkPerRate" ~ '^\s*-?[0-9.]+\s*$' AND t."Sal_BrkPerRate"::numeric <> 0
         AND NOT coalesce(v.extra, '{}'::jsonb) ? 'brokeragePct'
    $q$, db);
    EXECUTE format($q$
      UPDATE public.vouchers v
         SET terms = jsonb_strip_nulls(jsonb_build_object(
               'dly', nullif(trim(t."Sal_TermDly"), ''), 'pay', nullif(trim(t."Sal_TermPay"), ''),
               'dispatch', nullif(trim(t."Sal_TermDis"), ''), 'condition', nullif(trim(t."Sal_TermCondi"), ''),
               'other', nullif(trim(t."Sal_TermOther"), '')))::text
        FROM legacy_%1$s."QuotationMst" t
        JOIN public.legacy_refs r ON r.entity = 'voucher' AND r.legacy_db = upper(%1$L)
                                 AND r.legacy_table = 'QuotationMst' AND r.legacy_key = t."Sal_Code"
       WHERE v.id = r.entity_id AND v.terms IS NULL
         AND trim(concat(t."Sal_TermDly", t."Sal_TermPay", t."Sal_TermDis", t."Sal_TermCondi", t."Sal_TermOther")) <> ''
    $q$, db);
    EXECUTE format($q$
      UPDATE public.vouchers v
         SET extra = coalesce(v.extra, '{}'::jsonb) || jsonb_build_object('partyGroup', p.name)
        FROM legacy_%1$s."QuotationMst" t
        JOIN public.legacy_refs r ON r.entity = 'voucher' AND r.legacy_db = upper(%1$L)
                                 AND r.legacy_table = 'QuotationMst' AND r.legacy_key = t."Sal_Code"
        JOIN public.persons p ON p.code = trim(t."Sal_Mistry") AND p.company_id = 1
       WHERE v.id = r.entity_id AND trim(coalesce(t."Sal_Mistry", '')) <> '' AND trim(coalesce(p.name, '')) <> ''
         AND NOT coalesce(v.extra, '{}'::jsonb) ? 'partyGroup'
    $q$, db);
  END LOOP;
END $$;
