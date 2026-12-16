-- Final Report (Trail Balance, Profit & Loss, Balance Sheet) as the old software: each account group keeps the old
-- GroupMst GR_GPNP (which statement it is in — BALANCE SHEET, GROSS EXPENSE/INCOME for the Trading part, NET
-- EXPENSE/INCOME for the Profit & Loss part; blank — in none), Gr_DefType (D / C) and GR_Position (the order of the
-- statements); and the Closing Balance (closing stock) typed for a period is kept (old ClosingBalProfitLossMst).
ALTER TABLE account_groups ADD COLUMN IF NOT EXISTS pl_class varchar(20);
ALTER TABLE account_groups ADD COLUMN IF NOT EXISTS def_type varchar(1);
ALTER TABLE account_groups ADD COLUMN IF NOT EXISTS position integer;
CREATE TABLE IF NOT EXISTS closing_stock_values (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  from_date date NOT NULL,
  to_date date NOT NULL,
  amount numeric NOT NULL DEFAULT 0,
  updated_by_id integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS closing_stock_period ON closing_stock_values (company_id, from_date, to_date);
DO $$
DECLARE s text; db text;
BEGIN
  IF to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  -- UMIYA20 first, UMIYA24 (the later) over it
  FOR s IN SELECT table_schema FROM information_schema.tables WHERE table_schema LIKE 'legacy\_%' AND table_name = 'GroupMst' ORDER BY table_schema LOOP
    db := upper(substr(s, 8));
    EXECUTE format($q$
      UPDATE public.account_groups g SET pl_class = upper(btrim(coalesce(m."GR_GPNP", ''))),
             def_type = nullif(upper(btrim(m."Gr_DefType")), ''),
             position = CASE WHEN btrim(m."GR_Position") ~ '^-?\d+$' THEN btrim(m."GR_Position")::int END
        FROM public.legacy_refs r JOIN %I."GroupMst" m ON m._row = r.legacy_row
       WHERE r.entity = 'account_group' AND r.legacy_db = %L AND r.legacy_table = 'GroupMst' AND r.entity_id = g.id$q$, s, db);
  END LOOP;
  FOR s IN SELECT table_schema FROM information_schema.tables WHERE table_schema LIKE 'legacy\_%' AND table_name = 'ClosingBalProfitLossMst' ORDER BY table_schema LOOP
    EXECUTE format($q$
      INSERT INTO public.closing_stock_values (company_id, from_date, to_date, amount)
      SELECT c.id, left(m."Cls_FromDt", 10)::date, left(m."Cls_ToDt", 10)::date, coalesce(nullif(m."Cls_Amount", ''), '0')::numeric
        FROM %I."ClosingBalProfitLossMst" m JOIN public.companies c ON c.id::text = btrim(m."Cls_CompCode")
       WHERE m."Cls_Type" = 'PROFIT_LOSS' AND m."Cls_FromDt" ~ '^\d{4}-\d{2}-\d{2}' AND m."Cls_ToDt" ~ '^\d{4}-\d{2}-\d{2}'
      ON CONFLICT (company_id, from_date, to_date) DO UPDATE SET amount = excluded.amount$q$, s);
  END LOOP;
END $$;
