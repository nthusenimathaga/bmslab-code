CREATE TABLE "building_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"month_start" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_top_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"amount" integer NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"invoice_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_envs" ADD COLUMN "files_bytes" bigint;--> statement-breakpoint
ALTER TABLE "app_envs" ADD COLUMN "database_bytes" bigint;--> statement-breakpoint
ALTER TABLE "app_envs" ADD COLUMN "measured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app_envs" ADD COLUMN "storage_told" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "paused_by" text;--> statement-breakpoint
ALTER TABLE "billing" ADD COLUMN "notices" jsonb;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "cycle" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "sms" integer;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "emails" integer;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "yearly_price_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "trial_days" integer DEFAULT 14 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "build_day_cents" integer DEFAULT 4500 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "build_week_cents" integer DEFAULT 8000 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "build_month_cents" integer DEFAULT 12000 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "monthly_sms" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "monthly_emails" integer DEFAULT 2000 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "online_apps" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "extra_app_cents" integer DEFAULT 19900 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_catalog" ADD COLUMN "test_apps" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "trial_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "trial_told" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "anchor_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "cycle" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "next_cycle" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "paid_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "apps_paid_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "building_grants" ADD CONSTRAINT "building_grants_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "building_grants" ADD CONSTRAINT "building_grants_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_top_ups" ADD CONSTRAINT "message_top_ups_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_top_ups" ADD CONSTRAINT "message_top_ups_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "building_grants_workspace_idx" ON "building_grants" USING btree ("workspace_id","month_start");--> statement-breakpoint
CREATE INDEX "message_top_ups_workspace_idx" ON "message_top_ups" USING btree ("workspace_id","channel","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "message_top_ups_invoice_idx" ON "message_top_ups" USING btree ("invoice_id");--> statement-breakpoint
UPDATE "plans_catalog" SET "name" = 'BMS', "price_cents" = 39900, "yearly_price_cents" = 29900 WHERE "key" = 'starter';--> statement-breakpoint
UPDATE "workspaces" SET "trial_ends_at" = now() + interval '14 days', "anchor_at" = now();--> statement-breakpoint
UPDATE "notification_prefs" SET "event" = 'usage' WHERE "event" = 'credits';
