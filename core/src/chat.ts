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
// With their text: excerpts overlap and span pages, so several can cover a cited page, and the
// chat page needs the text to tell which one a claim came from (sourceForCitation below).
export const chatSourceSchema = chunkSourceSchema;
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

// The claim a tag supports: the sentence (or list line) that ends at the tag. Tags right before it
// belong to the same claim ("... sink [p.4] [p.5]"), and the claim's own full stop may come
// before or after the tag ("... sink. [p.4]").
export function claimBefore(text: string, index: number): string {
  let before = text.slice(0, index).trimEnd();
  for (let tag = TRAILING_TAG.exec(before); tag; tag = TRAILING_TAG.exec(before)) {
    before = before.slice(0, tag.index).trimEnd();
  }
  before = before.replace(/[.!?;:]+$/, '');
  // The sentence starts after the last line break or sentence end (a full stop followed by a space,
  // so "2.5" and "e.g" in the middle of a word do not count).
  const ends = [...before.matchAll(/[.!?](?=\s)/g)].map((m) => m.index);
  const start = Math.max(before.lastIndexOf('\n'), ...ends) + 1;
  return before.slice(start).trim();
}
const TRAILING_TAG = /[[\u3010]\s*pp?\.[^\]\u3011]{0,60}[\]\u3011]$/;

// Which excerpt a tag opens. A page number alone can be ambiguous: excerpts overlap and span
// pages, so "p.13" can be in three of an answer's excerpts (seen in the Phase 4 checkpoint). Of
// those, the one sharing the most words with the claim; on a tie, the first (the best-ranked).
// Words are compared by their first 6 letters, a cheap stand-in for stemming
// ("generated" ~ "generation").
export function sourceForCitation<T extends { pageStart: number; pageEnd: number; text: string }>(
  page: number,
  claim: string,
  sources: T[],
): T | undefined {
  const covering = sources.filter((s) => page >= s.pageStart && page <= s.pageEnd);
  if (covering.length < 2) return covering[0];
  const words = [...new Set(claim.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])].map((w) => w.slice(0, 6));
  let best = covering[0];
  let bestScore = -1;
  for (const source of covering) {
    const text = source.text.toLowerCase();
    const score = words.filter((w) => text.includes(w)).length;
    if (score > bestScore) [best, bestScore] = [source, score];
  }
  return best;
}
