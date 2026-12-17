-- Transaction Lock as the old FrmTransactionLock (TrnLockMst): a period (start - end date) of a company is locked
-- for the transaction types ticked (BookListMst Book_Id = the book's Bok_TraType); no entry of such a book can be
-- inserted, updated or deleted in the period. The old Year End Process locks the whole year (TLoc_IsYearEndLock = 1,
-- every type): here that is the financial year's lock, set from the old year-end locks of each company and year,
-- so the years the old software had closed are closed and the others stay open, as they were.
CREATE TABLE IF NOT EXISTS transaction_locks (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  tran_type integer NOT NULL,
  created_by_id integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS transaction_lock_key ON transaction_locks (company_id, start_date, end_date, tran_type);
DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY['legacy_umiya24', 'legacy_umiya20'] LOOP
    IF to_regclass(s || '."TrnLockMst"') IS NULL THEN CONTINUE; END IF;
    EXECUTE format($q$
      INSERT INTO transaction_locks (company_id, start_date, end_date, tran_type, created_at)
      SELECT c.id, t."TLOC_StDt"::timestamp::date, t."TLOC_EndDt"::timestamp::date, t."TLOC_Type"::int, coalesce(nullif(t."TLOC_CDateTime", '')::timestamp, now())
      FROM %I."TrnLockMst" t JOIN companies c ON c.id::text = t."CompCode"
      WHERE t."TLOC_Selected" = '1' AND coalesce(t."TLoc_IsYearEndLock", '0') <> '1' AND t."TLOC_Type" ~ '^\d+$'
      ON CONFLICT DO NOTHING $q$, s);
  END LOOP;
  IF to_regclass('legacy_umiya24."TrnLockMst"') IS NOT NULL AND to_regclass('legacy_umiya20."TrnLockMst"') IS NOT NULL THEN
    UPDATE financial_years f SET is_locked = EXISTS (
      SELECT 1 FROM (SELECT "CompCode", "TLOC_StDt", "TLoc_IsYearEndLock" FROM legacy_umiya24."TrnLockMst"
                     UNION ALL SELECT "CompCode", "TLOC_StDt", "TLoc_IsYearEndLock" FROM legacy_umiya20."TrnLockMst") y
      WHERE y."CompCode" = f.company_id::text AND y."TLoc_IsYearEndLock" = '1' AND y."TLOC_StDt"::timestamp::date = f.start_date),
      updated_at = now();
  END IF;
END $$;
