CREATE TABLE "buyer_delivery_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text,
	"recipient_name" text NOT NULL,
	"phone" text NOT NULL,
	"governorate" text NOT NULL,
	"wilayat" text NOT NULL,
	"area" text NOT NULL,
	"way" text,
	"building" text NOT NULL,
	"landmark" text,
	"country" text DEFAULT 'OM' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "buyer_delivery_addresses_country" CHECK ("buyer_delivery_addresses"."country" IN ('OM','AE','SA','QA','KW','BH'))
);
--> statement-breakpoint
ALTER TABLE "buyer_delivery_addresses" ADD CONSTRAINT "buyer_delivery_addresses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "buyer_delivery_addresses_user_idx" ON "buyer_delivery_addresses" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "buyer_delivery_addresses_one_default" ON "buyer_delivery_addresses" USING btree ("user_id") WHERE "buyer_delivery_addresses"."is_default";