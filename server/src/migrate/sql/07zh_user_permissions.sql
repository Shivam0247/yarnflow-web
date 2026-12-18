-- User Management as the old software: each user's rights per menu (old FormPermission FTYPE FORM: Show / FAdd / FEdit /
-- FDelete / FPrint / FApprove, by the old FormMst id) and the companies the user may open (FTYPE COMPANY, Show = 1).
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  form_code integer NOT NULL,
  can_show boolean NOT NULL DEFAULT false,
  can_add boolean NOT NULL DEFAULT false,
  can_edit boolean NOT NULL DEFAULT false,
  can_delete boolean NOT NULL DEFAULT false,
  can_print boolean NOT NULL DEFAULT false,
  can_approve boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, form_code)
);
DO $$
BEGIN
  IF to_regclass('legacy_umiya24."FormPermission"') IS NULL THEN RETURN; END IF;
  INSERT INTO user_permissions (user_id, form_code, can_show, can_add, can_edit, can_delete, can_print, can_approve)
  SELECT r.entity_id, p."FormCode"::int, coalesce(p."Show", '0') = '1', coalesce(p."FAdd", '0') = '1', coalesce(p."FEdit", '0') = '1',
         coalesce(p."FDelete", '0') = '1', coalesce(p."FPrint", '0') = '1', coalesce(p."FApprove", '0') = '1'
  FROM legacy_umiya24."FormPermission" p
  JOIN legacy_refs r ON r.entity = 'user' AND r.legacy_key = p."Emp_Code"
  JOIN users u ON u.id = r.entity_id
  WHERE p."FTYPE" = 'FORM' AND p."FormCode" ~ '^\d+$'
  ON CONFLICT DO NOTHING;
  -- the companies each old user could open
  DELETE FROM user_companies uc USING legacy_refs r
   WHERE r.entity = 'user' AND r.entity_id = uc.user_id
     AND NOT EXISTS (SELECT 1 FROM legacy_umiya24."FormPermission" p WHERE p."Emp_Code" = r.legacy_key AND p."FTYPE" = 'COMPANY' AND p."Show" = '1' AND p."FormCode" = uc.company_id::text)
     AND EXISTS (SELECT 1 FROM legacy_umiya24."FormPermission" p WHERE p."Emp_Code" = r.legacy_key AND p."FTYPE" = 'COMPANY');
END $$;
