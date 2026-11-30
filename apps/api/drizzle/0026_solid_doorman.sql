ALTER TABLE "rfqs" ALTER COLUMN "product_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "rfqs" ADD COLUMN "garage_post_id" uuid;--> statement-breakpoint
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_garage_post_id_garage_posts_id_fk" FOREIGN KEY ("garage_post_id") REFERENCES "public"."garage_posts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rfqs_garage_seller_idx" ON "rfqs" USING btree ("garage_post_id","seller_user_id") WHERE "rfqs"."garage_post_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_source" CHECK (("rfqs"."product_id" IS NULL) <> ("rfqs"."garage_post_id" IS NULL));