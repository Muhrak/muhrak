CREATE TYPE "public"."seller_kind" AS ENUM('seller', 'manufacturer');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "seller_kind" "seller_kind";--> statement-breakpoint
-- Every seller signed up before 6 Dec 2026 is a parts seller.
UPDATE "users" SET "seller_kind" = 'seller' WHERE "role" = 'seller';--> statement-breakpoint
CREATE INDEX "users_manufacturer_idx" ON "users" USING btree ("id") WHERE "users"."seller_kind" = 'manufacturer';--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_seller_kind" CHECK (("users"."role" = 'seller') = ("users"."seller_kind" IS NOT NULL));