import { z } from 'zod';
import { cardsStatusSchema } from './cards.ts';

// FR-8: each document is grouped into 5 to 15 named topics. Flashcards (FR-15), quizzes (FR-17)
// and mastery (FR-20) all work per topic.
export const TOPICS_MIN = 5;
export const TOPICS_MAX = 15;

// What the language model must answer when it groups a document into topics. The server sends it
// to the model as a JSON Schema (the model's "answer form") and checks the answer against it.
//
// Deliberately loose: no length limits here. A model that answers 16 topics or a 90-character
// name would fail the whole call; the server trims such answers instead (topics/grouping.ts).
// The .describe() texts are part of the JSON Schema: the model reads them as instructions.
//
// strictObject, not object: its JSON Schema says "additionalProperties": false (no other keys).
// Groq's structured output refuses a schema without that on every object (found 2026-12-11, when
// Groq first answered as the fallback: 400 "additionalProperties:false must be set").
export const topicGroupingSchema = z.strictObject({
  topics: z.array(
    z.strictObject({
      name: z.string().describe('Short topic name, 2 to 6 words, in the language of the notes'),
      summary: z.string().describe('One sentence saying what this topic covers'),
      excerpts: z.array(z.number().int()).describe('The numbers of the excerpts that belong to this topic'),
    }),
  ),
});
export type TopicGrouping = z.infer<typeof topicGroupingSchema>;

// One topic as the client sees it, with the pages its excerpts come from.
export const topicSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  summary: z.string(),
  pageStart: z.number().int(),
  pageEnd: z.number().int(),
  chunkCount: z.number().int(), // how many excerpts (chunks) belong to it
  cardsStatus: cardsStatusSchema, // where its flashcards are (Phase 5)
  cardCount: z.number().int(),
});
export type TopicDto = z.infer<typeof topicSchema>;

export const topicIdSchema = z.uuid('Invalid topic id');

// GET /topics/:id: one topic with the document it comes from (the topic's cards page).
export const topicDetailSchema = topicSchema.extend({
  documentId: z.uuid(),
  documentTitle: z.string(),
});
export type TopicDetailDto = z.infer<typeof topicDetailSchema>;
