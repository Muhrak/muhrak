ALTER TABLE "orders" ADD COLUMN "completed_by" text;--> statement-breakpoint
-- Orders completed before this column: who completed them, from the order history (latest "completed" event).
UPDATE "orders" o SET "completed_by" = e."actor"
FROM (
  SELECT DISTINCT ON ("order_id") "order_id", "actor"
  FROM "order_events"
  WHERE "to_status" = 'completed' AND "actor" IN ('buyer','system','admin')
  ORDER BY "order_id", "created_at" DESC, "id" DESC
) e
WHERE o."id" = e."order_id" AND o."status" = 'completed' AND o."completed_by" IS NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_completed_by" CHECK ("orders"."completed_by" IS NULL OR "orders"."completed_by" IN ('buyer','system','admin'));
