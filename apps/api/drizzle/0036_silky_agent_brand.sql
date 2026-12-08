CREATE TYPE "public"."store_document_language" AS ENUM('en', 'ar', 'other');--> statement-breakpoint
CREATE TYPE "public"."store_document_type" AS ENUM('catalogue', 'manual', 'certificate', 'warranty', 'other');--> statement-breakpoint
ALTER TYPE "public"."upload_purpose" ADD VALUE 'store_document';--> statement-breakpoint
CREATE TABLE "store_document_products" (
	"document_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_document_products_document_id_product_id_pk" PRIMARY KEY("document_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "store_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seller_user_id" uuid NOT NULL,
	"upload_id" uuid NOT NULL,
	"title" text NOT NULL,
	"type" "store_document_type" NOT NULL,
	"language" "store_document_language" NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"original_filename" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_documents_upload_id_unique" UNIQUE("upload_id"),
	CONSTRAINT "store_documents_title" CHECK (char_length("store_documents"."title") BETWEEN 1 AND 120),
	CONSTRAINT "store_documents_size" CHECK ("store_documents"."file_size_bytes" BETWEEN 1 AND 10485760)
);
--> statement-breakpoint
ALTER TABLE "store_document_products" ADD CONSTRAINT "store_document_products_document_id_store_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."store_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_document_products" ADD CONSTRAINT "store_document_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_documents" ADD CONSTRAINT "store_documents_seller_user_id_users_id_fk" FOREIGN KEY ("seller_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_documents" ADD CONSTRAINT "store_documents_upload_id_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "store_document_products_product_idx" ON "store_document_products" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "store_documents_seller_created_idx" ON "store_documents" USING btree ("seller_user_id","created_at");