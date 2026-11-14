DROP TABLE "credit_ledger" CASCADE;--> statement-breakpoint
ALTER TABLE "billing" DROP COLUMN "low_credits_told";--> statement-breakpoint
ALTER TABLE "invites" DROP COLUMN "credits";--> statement-breakpoint
ALTER TABLE "invoices" DROP COLUMN "credits";--> statement-breakpoint
ALTER TABLE "plans_catalog" DROP COLUMN "monthly_credits";--> statement-breakpoint
ALTER TABLE "plans_catalog" DROP COLUMN "daily_sms";--> statement-breakpoint
ALTER TABLE "plans_catalog" DROP COLUMN "daily_emails";