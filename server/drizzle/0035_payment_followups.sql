-- Payment Followup Entry / List as the old FrmPaymentFollowupList / FrmPaymentFollowupEntry (PaymentFollowUpMst,
-- Ftype PAYFOLLOWUP): the follow-ups made in the old software come over with their Followup Id, party, dates,
-- description, user, next days / date, count, status and close date. UMIYA24 (the books in use) keeps its Followup
-- Ids; the few older UMIYA20 ones follow after them (their old Id kept in legacy_refs).
CREATE TABLE IF NOT EXISTS payment_followups (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  entry_company_id integer,
  no integer NOT NULL,
  party_id integer NOT NULL,
  date date NOT NULL,
  description text NOT NULL,
  user_id integer,
  next_days integer NOT NULL DEFAULT 0,
  next_date date,
  count_no integer NOT NULL DEFAULT 1,
  status varchar(10) NOT NULL DEFAULT 'OPEN',
  close_date date,
  side varchar(10),
  cost_center_id integer,
  created_by_id integer,
  updated_by_id integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_followup_no ON payment_followups (company_id, no);
CREATE INDEX IF NOT EXISTS payment_followup_party ON payment_followups (party_id);
DO $$
DECLARE s text; db text;
BEGIN
  IF to_regclass('public.legacy_refs') IS NULL THEN RETURN; END IF;
  FOR s IN SELECT table_schema FROM information_schema.tables WHERE table_schema LIKE 'legacy\_%' AND table_name = 'PaymentFollowUpMst' ORDER BY table_schema DESC LOOP
    db := upper(substr(s, 8));
    EXECUTE format($q$
      WITH src AS (
        SELECT f.*, a.id AS party_id, c.id AS com_id, coalesce(c.master_company_id, c.id) AS mc_id,
               (SELECT r.entity_id FROM public.legacy_refs r WHERE r.entity = 'user' AND r.legacy_table = 'user_login' AND r.legacy_key = btrim(f."Fl_UserCode") LIMIT 1) AS uid,
               (SELECT r.entity_id FROM public.legacy_refs r WHERE r.entity = 'user' AND r.legacy_table = 'user_login' AND r.legacy_key = btrim(f."Fl_Uname") LIMIT 1) AS cuid,
               (SELECT cc.id FROM public.cost_centers cc WHERE cc.company_id = 1 AND cc.legacy_code = btrim(f."Fl_CostCenterCode") LIMIT 1) AS ccid
          FROM %I."PaymentFollowUpMst" f
          JOIN public.companies c ON c.id::text = btrim(f."Fl_ComCode")
          JOIN public.accounts a ON a.company_id = coalesce(c.master_company_id, c.id) AND a.legacy_code = btrim(f."Fl_PCode")
         WHERE btrim(coalesce(f."Fl_Id", '')) ~ '^\d+$'
      ), num AS (
        SELECT s.*, CASE WHEN EXISTS (SELECT 1 FROM public.payment_followups x WHERE x.company_id = s.mc_id AND x.no = btrim(s."Fl_Id")::int)
                         THEN coalesce((SELECT max(x.no) FROM public.payment_followups x WHERE x.company_id = s.mc_id), 0)
                              + row_number() OVER (PARTITION BY s.mc_id ORDER BY btrim(s."Fl_Id")::int)
                         ELSE btrim(s."Fl_Id")::int END AS new_no
          FROM src s
         WHERE NOT EXISTS (SELECT 1 FROM public.legacy_refs r WHERE r.entity = 'payment_followup' AND r.legacy_db = %L AND r.legacy_table = 'PaymentFollowUpMst' AND r.legacy_key = btrim(s."Fl_Id"))
      ), ins AS (
        INSERT INTO public.payment_followups (company_id, entry_company_id, no, party_id, date, description, user_id, next_days, next_date, count_no,
                                              status, close_date, side, cost_center_id, created_by_id, updated_by_id, created_at, updated_at)
        SELECT mc_id, com_id, new_no, party_id, left("Fl_Dt", 10)::date, coalesce("Fl_Desc", ''), uid,
               coalesce(nullif(btrim("Fl_NextFlDays"), ''), '0')::numeric::int, nullif(left(coalesce("Fl_NextFlDt", ''), 10), '')::date,
               coalesce(nullif(btrim("Fl_CountNo"), ''), '1')::numeric::int, coalesce(nullif(upper(btrim("Fl_Status")), ''), 'OPEN'),
               nullif(left(coalesce("Fl_CloseDt", ''), 10), '')::date, coalesce(nullif(btrim("Fl_FType"), ''), 'Sale'), ccid, cuid, cuid,
               coalesce(nullif("Fl_CUDatetime", '')::timestamp, now()), coalesce(nullif("Fl_UDateTime", '')::timestamp, now())
          FROM num
        ON CONFLICT (company_id, no) DO NOTHING
        RETURNING id, no, company_id
      )
      INSERT INTO public.legacy_refs (entity, entity_id, legacy_db, legacy_table, legacy_key, legacy_row)
      SELECT 'payment_followup', i.id, %L, 'PaymentFollowUpMst', btrim(s."Fl_Id"), s._row
        FROM ins i JOIN num s ON s.new_no = i.no AND s.mc_id = i.company_id$q$, s, db, db);
  END LOOP;
END $$;
