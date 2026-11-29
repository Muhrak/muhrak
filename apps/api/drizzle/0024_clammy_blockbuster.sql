ALTER TABLE "orders" DROP CONSTRAINT "orders_cancelled_by";--> statement-breakpoint
ALTER TABLE "order_events" ADD COLUMN "internal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "problem_resolved_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "problem_resolved_by" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "problem_resolution" text;--> statement-breakpoint
CREATE INDEX "orders_created_idx" ON "orders" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "orders_open_problems_idx" ON "orders" USING btree ("problem_reported_at") WHERE "orders"."problem_reported_at" IS NOT NULL AND "orders"."problem_resolved_at" IS NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_problem_resolved" CHECK ("orders"."problem_resolved_at" IS NULL OR "orders"."problem_reported_at" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_cancelled_by" CHECK ("orders"."cancelled_by" IS NULL OR "orders"."cancelled_by" IN ('buyer','seller','system','admin'));