ALTER TABLE "seller_profiles" ADD COLUMN "map_url" text;--> statement-breakpoint
ALTER TABLE "seller_profiles" ADD COLUMN "map_lat" double precision;--> statement-breakpoint
ALTER TABLE "seller_profiles" ADD COLUMN "map_lng" double precision;--> statement-breakpoint
ALTER TABLE "seller_profiles" ADD CONSTRAINT "seller_profiles_map_pin" CHECK (("seller_profiles"."map_lat" is null and "seller_profiles"."map_lng" is null) or ("seller_profiles"."map_url" is not null and "seller_profiles"."map_lat" between -90 and 90 and "seller_profiles"."map_lng" between -180 and 180));