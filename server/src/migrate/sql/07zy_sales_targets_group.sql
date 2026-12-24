-- Sales targets are kept for the group (its main company): the Sales app shows a group's companies together.
-- Targets saved under another company of a group move to the group's main company (added to one already there).
INSERT INTO "sales_targets" ("company_id", "user_id", "month", "target_kg")
SELECT c."master_company_id", t."user_id", t."month", sum(t."target_kg")
FROM "sales_targets" t JOIN "companies" c ON c."id" = t."company_id"
WHERE c."master_company_id" IS NOT NULL
GROUP BY c."master_company_id", t."user_id", t."month"
ON CONFLICT ("company_id", "user_id", "month") DO UPDATE SET "target_kg" = "sales_targets"."target_kg" + excluded."target_kg", "updated_at" = now();
--> statement-breakpoint
DELETE FROM "sales_targets" t USING "companies" c WHERE c."id" = t."company_id" AND c."master_company_id" IS NOT NULL;
