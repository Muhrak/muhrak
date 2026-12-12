CREATE TABLE "garage_post_seller_activity" (
	"post_id" uuid NOT NULL,
	"seller_user_id" uuid NOT NULL,
	"viewed_at" timestamp with time zone NOT NULL,
	"replied_at" timestamp with time zone,
	CONSTRAINT "garage_post_seller_activity_post_id_seller_user_id_pk" PRIMARY KEY("post_id","seller_user_id")
);
--> statement-breakpoint
ALTER TABLE "garage_post_seller_activity" ADD CONSTRAINT "garage_post_seller_activity_post_id_garage_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."garage_posts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_post_seller_activity" ADD CONSTRAINT "garage_post_seller_activity_seller_user_id_users_id_fk" FOREIGN KEY ("seller_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Backfill: sellers who already replied to a post (sent their first message) count as viewed and replied.
INSERT INTO "garage_post_seller_activity" ("post_id", "seller_user_id", "viewed_at", "replied_at")
SELECT "garage_post_id", "seller_user_id", "seller_intro_at", "seller_intro_at" FROM "rfqs"
WHERE "garage_post_id" IS NOT NULL AND "seller_intro_at" IS NOT NULL
ON CONFLICT DO NOTHING;
