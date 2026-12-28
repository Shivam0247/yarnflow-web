-- The old File Upload / "Upload Document" (DocMst): files kept against an entry (a purchase bill's PDF, a sale bill, an
-- order) or a master (a party, or a party group / broker — old "Mistry"). The file itself is on the server's disk; this row says what and where.
CREATE TABLE IF NOT EXISTS attachments (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id),
  entity varchar(10) NOT NULL CHECK (entity IN ('voucher', 'account', 'person')),
  entity_id integer NOT NULL,
  file_name varchar(200) NOT NULL,
  mime varchar(120) NOT NULL,
  size integer NOT NULL,
  path varchar(300) NOT NULL,
  note varchar(300),
  created_by_id integer REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_entity_idx ON attachments (entity, entity_id);
