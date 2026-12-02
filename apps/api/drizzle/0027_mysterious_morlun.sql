ALTER TABLE "rfqs" ADD COLUMN "seller_intro_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rfqs" ADD COLUMN "seller_intro" text;--> statement-breakpoint
-- Garage replies made before 2 Dec 2026 were already announced (chat opened, buyer emailed): count them as sent.
UPDATE "rfqs" SET "seller_intro_at" = "created_at" WHERE "garage_post_id" IS NOT NULL AND "seller_intro_at" IS NULL;
