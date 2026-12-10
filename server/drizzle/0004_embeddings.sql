-- Hand-added: chunks made before this migration have no embedding, and the new column is NOT NULL.
-- Drop them and send their documents back to 'processing'; IngestionRecovery re-processes them on start-up.
DELETE FROM "chunks";--> statement-breakpoint
UPDATE "documents" SET "status" = 'processing' WHERE "status" = 'ready';--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "embedding" vector(384) NOT NULL;--> statement-breakpoint
CREATE INDEX "chunks_embedding_idx" ON "chunks" USING hnsw ("embedding" vector_cosine_ops);