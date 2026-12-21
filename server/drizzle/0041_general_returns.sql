-- old General Sale Return (GENSALRTN) and General Purchase Return (GENPURRTN)
ALTER TYPE "public"."voucher_type" ADD VALUE IF NOT EXISTS 'GENERAL_SALE_RETURN';--> statement-breakpoint
ALTER TYPE "public"."voucher_type" ADD VALUE IF NOT EXISTS 'GENERAL_PURCHASE_RETURN';
