CREATE TYPE "public"."manufacturer_import_kind" AS ENUM('manufacturer', 'product');--> statement-breakpoint
CREATE TABLE "manufacturer_imports" (
	"import_key" text PRIMARY KEY NOT NULL,
	"kind" "manufacturer_import_kind" NOT NULL,
	"target_id" uuid NOT NULL,
	"manufacturer_user_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manufacturer_imports_key" CHECK (char_length("manufacturer_imports"."import_key") BETWEEN 1 AND 120)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "managed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "manufacturer_imports" ADD CONSTRAINT "manufacturer_imports_manufacturer_user_id_users_id_fk" FOREIGN KEY ("manufacturer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manufacturer_imports" ADD CONSTRAINT "manufacturer_imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "manufacturer_imports_manufacturer_idx" ON "manufacturer_imports" USING btree ("manufacturer_user_id","kind");--> statement-breakpoint
CREATE INDEX "users_managed_idx" ON "users" USING btree ("created_at","id") WHERE "users"."managed_at" is not null;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_managed_manufacturer" CHECK ("users"."managed_at" IS NULL OR "users"."seller_kind" = 'manufacturer');