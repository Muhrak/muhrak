ALTER TYPE "public"."product_availability" ADD VALUE 'on_request';--> statement-breakpoint
-- Part type gets "other" and becomes required. A value added with ADD VALUE cannot be used in the
-- same transaction, so the type is rebuilt instead; products without a part type become "other".
ALTER TYPE "public"."product_part_source" RENAME TO "product_part_source_old";--> statement-breakpoint
CREATE TYPE "public"."product_part_source" AS ENUM('genuine', 'aftermarket', 'other');--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "part_source" TYPE "public"."product_part_source" USING "part_source"::text::"public"."product_part_source";--> statement-breakpoint
DROP TYPE "public"."product_part_source_old";--> statement-breakpoint
UPDATE "products" SET "part_source" = 'other' WHERE "part_source" IS NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "part_source" SET DEFAULT 'other';--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "part_source" SET NOT NULL;--> statement-breakpoint
-- "Ships in X days" allows 1-90 days now.
ALTER TABLE "products" DROP CONSTRAINT "products_lead_time";--> statement-breakpoint
UPDATE "products" SET "lead_time_days" = 90 WHERE "lead_time_days" > 90;--> statement-breakpoint
ALTER TABLE "product_fitments" ADD COLUMN "year_from" integer;--> statement-breakpoint
ALTER TABLE "product_fitments" ADD COLUMN "year_to" integer;--> statement-breakpoint
-- A "model" that is only a year ("2021" or "2018-2022") moves to the year columns; the model is left
-- empty and the seller must add it on the next save.
UPDATE "product_fitments" SET "year_from" = substring("model" from '(\d{4})')::int, "year_to" = NULLIF(substring("model" from '\d{4}\s*[-–]\s*(\d{4})')::int, substring("model" from '(\d{4})')::int), "model" = ''
  WHERE "model" ~ '^\s*\d{4}(\s*[-–]\s*\d{4})?\s*$'
    AND substring("model" from '(\d{4})')::int BETWEEN 1950 AND 2100
    AND coalesce(substring("model" from '\d{4}\s*[-–]\s*(\d{4})')::int, 2100) BETWEEN substring("model" from '(\d{4})')::int AND 2100;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sku" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "units_per_pack" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "min_order_quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "warranty_months" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "origin_country" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "weight_grams" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "length_mm" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "width_mm" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "height_mm" integer;--> statement-breakpoint
CREATE INDEX "products_brand_lower_idx" ON "products" USING btree (lower("brand") text_pattern_ops);--> statement-breakpoint
ALTER TABLE "product_fitments" ADD CONSTRAINT "product_fitments_years" CHECK (("product_fitments"."year_from" IS NULL AND "product_fitments"."year_to" IS NULL) OR ("product_fitments"."year_from" BETWEEN 1950 AND 2100 AND ("product_fitments"."year_to" IS NULL OR "product_fitments"."year_to" BETWEEN "product_fitments"."year_from" AND 2100)));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_units_per_pack" CHECK ("products"."units_per_pack" BETWEEN 1 AND 10000);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_moq" CHECK ("products"."min_order_quantity" BETWEEN 1 AND 1000000);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_warranty" CHECK ("products"."warranty_months" IS NULL OR "products"."warranty_months" IN (0, 3, 6, 12, 24));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_origin_country" CHECK ("products"."origin_country" IS NULL OR "products"."origin_country" ~ '^[A-Z]{2}$');--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_weight" CHECK ("products"."weight_grams" IS NULL OR "products"."weight_grams" BETWEEN 1 AND 100000000);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_dimensions" CHECK (("products"."length_mm" IS NULL AND "products"."width_mm" IS NULL AND "products"."height_mm" IS NULL) OR ("products"."length_mm" BETWEEN 1 AND 100000 AND "products"."width_mm" BETWEEN 1 AND 100000 AND "products"."height_mm" BETWEEN 1 AND 100000));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_sku" CHECK ("products"."sku" IS NULL OR char_length("products"."sku") BETWEEN 1 AND 60);--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_lead_time" CHECK ("products"."lead_time_days" IS NULL OR "products"."lead_time_days" BETWEEN 1 AND 90);