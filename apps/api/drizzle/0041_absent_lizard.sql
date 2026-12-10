CREATE TABLE "buyer_verified_phones" (
	"user_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "buyer_verified_phones_user_id_phone_pk" PRIMARY KEY("user_id","phone")
);
--> statement-breakpoint
CREATE TABLE "phone_verification_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"outcome" text DEFAULT 'pending' NOT NULL,
	"provider" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phone_verification_sends_outcome" CHECK ("phone_verification_sends"."outcome" IN ('pending','sent','failed'))
);
--> statement-breakpoint
ALTER TABLE "buyer_verified_phones" ADD CONSTRAINT "buyer_verified_phones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_verification_sends" ADD CONSTRAINT "phone_verification_sends_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "phone_verification_sends_user_idx" ON "phone_verification_sends" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "phone_verification_sends_phone_idx" ON "phone_verification_sends" USING btree ("phone","created_at");--> statement-breakpoint
CREATE INDEX "phone_verification_sends_created_idx" ON "phone_verification_sends" USING btree ("created_at");