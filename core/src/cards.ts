import { z } from 'zod';

// Flashcards (FR-15, FR-16): what the language model must answer, what the API returns, and what
// the student may send when adding or editing a card.

export const CARD_FRONT_MAX_CHARS = 300;
export const CARD_BACK_MAX_CHARS = 1000;

// Where a topic's cards are: 'none' until the student asks, then 'generating', 'ready' or 'failed'.
export const cardsStatusSchema = z.enum(['none', 'generating', 'ready', 'failed']);
export type CardsStatus = z.infer<typeof cardsStatusSchema>;

export const cardAuthorSchema = z.enum(['ai', 'user']);
export type CardAuthor = z.infer<typeof cardAuthorSchema>;

// The model's answer for one topic. Loose on purpose, like topicGroupingSchema: one card with a
// 400-character front must not fail the whole call; the server checks each card and drops the bad
// ones (wrong excerpt number, a page outside that excerpt, empty text).
// strictObject for Groq (it needs "additionalProperties": false); .describe() texts are read by
// the model as part of the JSON Schema.
export const cardGenerationSchema = z.strictObject({
  cards: z.array(
    z.strictObject({
      front: z.string().describe('A question or prompt that tests one fact or idea, answerable without seeing the notes'),
      back: z.string().describe('The answer, in 1 to 3 short sentences, taken only from the excerpt'),
      excerpt: z.number().int().describe('The number of the excerpt the card is based on'),
      page: z.number().int().describe('The page of that excerpt where the answer is written'),
      // The server finds this in the excerpt and takes the page from where it sits (server
      // src/generation/locate-quote.ts); a quote that is not there drops the card.
      quote: z.string().describe('5 to 25 words copied exactly from that excerpt: the words that hold the answer'),
    }),
  ),
});
export type CardGeneration = z.infer<typeof cardGenerationSchema>;

// One card as the client sees it.
export const cardSchema = z.object({
  id: z.uuid(),
  topicId: z.uuid(),
  chunkId: z.uuid().nullable(), // the excerpt behind its [p.N] tag; null for the student's own cards
  front: z.string(),
  back: z.string(),
  sourcePage: z.number().int().nullable(),
  createdBy: cardAuthorSchema,
  reported: z.boolean(),
  createdAt: z.string(), // ISO date string
});
export type CardDto = z.infer<typeof cardSchema>;
export const cardListSchema = z.array(cardSchema);

export const cardIdSchema = z.uuid('Invalid card id');

// GET /cards?topicId=...
export const cardsQuerySchema = z.object({ topicId: z.uuid('Invalid topic id') });

const front = z
  .string()
  .trim()
  .min(1, 'Write the question side')
  .max(CARD_FRONT_MAX_CHARS, `Keep the question under ${CARD_FRONT_MAX_CHARS} characters`);
const back = z
  .string()
  .trim()
  .min(1, 'Write the answer side')
  .max(CARD_BACK_MAX_CHARS, `Keep the answer under ${CARD_BACK_MAX_CHARS} characters`);

// POST /cards: the student adds a card to a topic (FR-16).
export const createCardSchema = z.object({
  topicId: z.uuid('Invalid topic id'),
  front,
  back,
  sourcePage: z.number().int().positive().nullable().optional(),
});
export type CreateCardInput = z.infer<typeof createCardSchema>;

// PATCH /cards/:id: change either side, or both. An empty body changes nothing, so it is refused.
export const updateCardSchema = z
  .object({ front: front.optional(), back: back.optional() })
  .refine((v) => v.front !== undefined || v.back !== undefined, 'Change the question or the answer');
export type UpdateCardInput = z.infer<typeof updateCardSchema>;
