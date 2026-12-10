CREATE TYPE "public"."document_source" AS ENUM('pdf', 'docx', 'txt', 'paste');--> statement-breakpoint
ALTER TABLE "documents" ALTER COLUMN "file_path" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "source" "document_source" NOT NULL;