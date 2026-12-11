import { z } from 'zod';

// Phase 4: asking questions about your notes (RAG chat).

export const chunkIdSchema = z.uuid('Invalid source id');

// The text behind a citation (FR-10): what the source panel shows when a [p.N] tag is clicked.
export const chunkSourceSchema = z.object({
  id: z.uuid(),
  documentId: z.uuid(),
  documentTitle: z.string(),
  pageStart: z.number().int(),
  pageEnd: z.number().int(),
  text: z.string(),
});
export type ChunkSourceDto = z.infer<typeof chunkSourceSchema>;

// ---- POST /api/chat ----

export const CHAT_QUESTION_MAX_CHARS = 2000;

// One message of the conversation, in the shape useChat() (AI SDK) sends it: a role and a list of
// parts ({ type: 'text', text }, data parts, ...). Loose on purpose: the server reads only the text
// parts. No 'system' role: the browser must not be able to write the server's instructions.
const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  parts: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })),
});

// The body of POST /api/chat. useChat() also sends `id`, `trigger` and `messageId`; z.object()
// drops keys it does not list.
export const chatRequestSchema = z.object({
  messages: z.array(chatMessageSchema).min(1).max(200),
  documentId: z.uuid().optional(), // only this document; default: all of the user's documents
  explainLikeNew: z.boolean().optional(), // FR-13
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

// Sent with every answer (as a `data-sources` part): the excerpts the answer was written from.
// No text: the source panel loads it with GET /api/chunks/:id when a [p.N] tag is clicked.
export const chatSourceSchema = chunkSourceSchema.omit({ text: true });
export type ChatSource = z.infer<typeof chatSourceSchema>;

// Sent instead of an answer (as a `data-not-in-notes` part) when the notes do not cover the
// question (FR-11). The language model is not called. `topics` are what the notes do cover,
// to suggest questions.
export const notInNotesSchema = z.object({
  reason: z.enum(['no-documents', 'no-match']),
  topics: z.array(z.object({ name: z.string(), documentTitle: z.string(), pageStart: z.number().int(), pageEnd: z.number().int() })),
});
export type NotInNotes = z.infer<typeof notInNotesSchema>;

// What the model answers when the excerpts do not contain the answer (the prompt asks for exactly
// this sentence), so the chat page can show it as "not in your notes" too.
export const NOT_IN_NOTES_ANSWER = "Your notes don't cover this.";

// ---- Citations: [p.4], [p.4-5], [p. 4, p. 6], [pp. 4-5] ----

export type Citation = { index: number; length: number; pages: number[] };

// Finds the page tags in an answer. Used by the server to check them (NFR-3) and by the chat page
// to turn them into clickable tags (FR-10), so both read them the same way.
export function parseCitations(text: string): Citation[] {
  const citations: Citation[] = [];
  // [ ... ] whose content starts with "p." or "pp." (e.g. not "[1]" or "[note]"). Also the CJK
  // brackets U+3010 and U+3011, which gpt-oss models write by habit (seen 2026-12-11).
  for (const match of text.matchAll(/[[\u3010]\s*pp?\.\s*\d[^\]\u3011]{0,60}[\]\u3011]/g)) {
    const pages = new Set<number>();
    // Each number or range inside: "4", "4-5" (models also write an en dash, U+2013, for ranges).
    for (const [, from, to] of match[0].matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)) {
      const start = Number(from);
      const end = to ? Number(to) : start;
      // A range of at most 20 pages; anything longer is not a real citation.
      for (let page = start; page <= end && page - start < 20; page++) pages.add(page);
    }
    citations.push({ index: match.index, length: match[0].length, pages: [...pages] });
  }
  return citations;
}
