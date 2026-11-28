ALTER TYPE "public"."order_status" ADD VALUE 'placed';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'confirmed';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE 'refused';--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_paid_at";--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "payment_due_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_method" text DEFAULT 'online' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "seller_respond_by" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "confirmed_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "cancelled_by" text;--> statement-breakpoint
CREATE INDEX "orders_respond_by_idx" ON "orders" USING btree ("seller_respond_by") WHERE "orders"."seller_respond_by" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_payment_method" CHECK ("orders"."payment_method" IN ('cash_on_delivery','online'));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_payment_due" CHECK (("orders"."payment_method" = 'online') = ("orders"."payment_due_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_cash_not_paid_online" CHECK ("orders"."payment_method" = 'online' OR "orders"."paid_at" IS NULL);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_cancelled_by" CHECK ("orders"."cancelled_by" IS NULL OR "orders"."cancelled_by" IN ('buyer','seller','system'));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_paid_at" CHECK ("orders"."payment_method" = 'cash_on_delivery' OR "orders"."status" = 'cancelled' OR ("orders"."status" = 'awaiting_payment') = ("orders"."paid_at" IS NULL));--> statement-breakpoint
-- Cash on delivery (Day 13): who cancelled the orders cancelled so far (Day 12: the buyer, or the time to pay ran out).
UPDATE "orders" SET "cancelled_by" = CASE WHEN "cancel_reason" LIKE 'Not paid%' THEN 'system' ELSE 'buyer' END WHERE "status" = 'cancelled' AND "cancelled_by" IS NULL;
