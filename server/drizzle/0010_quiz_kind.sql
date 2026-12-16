CREATE TYPE "public"."quiz_kind" AS ENUM('chosen', 'practice');--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "kind" "quiz_kind" DEFAULT 'chosen' NOT NULL;