CREATE TABLE "topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "topic_id" uuid;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "topics_document_id_idx" ON "topics" USING btree ("document_id","position");--> statement-breakpoint
ALTER TABLE "chunks" ADD CONSTRAINT "chunks_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chunks_topic_id_idx" ON "chunks" USING btree ("topic_id");--> statement-breakpoint
-- Hand-added: documents processed before topics existed go back to 'processing', so that
-- IngestionRecovery processes them again on start-up and they get topics too.
UPDATE "documents" SET "status" = 'processing' WHERE "status" = 'ready';