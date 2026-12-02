CREATE TABLE "ai_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"switched_on" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "ai_settings_single_row" CHECK ("ai_settings"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "garage_posts" ADD COLUMN "removed_reason" text;--> statement-breakpoint
ALTER TABLE "garage_posts" ADD COLUMN "removed_by" uuid;--> statement-breakpoint
ALTER TABLE "ai_settings" ADD CONSTRAINT "ai_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_posts" ADD CONSTRAINT "garage_posts_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garage_posts_created_idx" ON "garage_posts" USING btree ("created_at","id");--> statement-breakpoint
ALTER TABLE "garage_posts" ADD CONSTRAINT "garage_posts_removed" CHECK (("garage_posts"."status" = 'removed') = ("garage_posts"."removed_reason" IS NOT NULL AND "garage_posts"."removed_by" IS NOT NULL));--> statement-breakpoint
-- The admin switch starts on: AI keeps running exactly as before (the server setting still decides too).
INSERT INTO "ai_settings" ("id", "switched_on") VALUES (1, true) ON CONFLICT ("id") DO NOTHING;
