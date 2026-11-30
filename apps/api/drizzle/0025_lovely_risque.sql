CREATE TYPE "public"."garage_condition" AS ENUM('any', 'new', 'used');--> statement-breakpoint
CREATE TYPE "public"."garage_post_status" AS ENUM('open', 'closed', 'expired', 'removed');--> statement-breakpoint
CREATE TABLE "garage_post_photos" (
	"post_id" uuid NOT NULL,
	"upload_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garage_post_photos_post_id_position_pk" PRIMARY KEY("post_id","position"),
	CONSTRAINT "garage_post_photos_upload_id_unique" UNIQUE("upload_id"),
	CONSTRAINT "garage_post_photos_position" CHECK ("garage_post_photos"."position" BETWEEN 0 AND 3)
);
--> statement-breakpoint
CREATE TABLE "garage_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "garage_posts_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1001 CACHE 1),
	"buyer_user_id" uuid NOT NULL,
	"post_key" uuid NOT NULL,
	"part_name" text NOT NULL,
	"part_number" text,
	"fitment" text,
	"quantity" integer NOT NULL,
	"condition" "garage_condition" NOT NULL,
	"needed_by" "rfq_needed_by" NOT NULL,
	"delivery_country" text NOT NULL,
	"delivery_city" text NOT NULL,
	"note" text,
	"status" "garage_post_status" DEFAULT 'open' NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"closed_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garage_posts_quantity" CHECK ("garage_posts"."quantity" BETWEEN 1 AND 100000),
	CONSTRAINT "garage_posts_country" CHECK ("garage_posts"."delivery_country" IN ('OM','AE','SA','QA','KW','BH')),
	CONSTRAINT "garage_posts_closed_at" CHECK (("garage_posts"."status" = 'open') = ("garage_posts"."closed_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "garage_post_photos" ADD CONSTRAINT "garage_post_photos_post_id_garage_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."garage_posts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_post_photos" ADD CONSTRAINT "garage_post_photos_upload_id_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_posts" ADD CONSTRAINT "garage_posts_buyer_user_id_users_id_fk" FOREIGN KEY ("buyer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "garage_posts_number_idx" ON "garage_posts" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "garage_posts_buyer_key_idx" ON "garage_posts" USING btree ("buyer_user_id","post_key");--> statement-breakpoint
CREATE INDEX "garage_posts_buyer_created_idx" ON "garage_posts" USING btree ("buyer_user_id","created_at","id");--> statement-breakpoint
CREATE INDEX "garage_posts_open_created_idx" ON "garage_posts" USING btree ("created_at","id") WHERE "garage_posts"."status" = 'open';