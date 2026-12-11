import { NOT_IN_NOTES_ANSWER, type ChatRequest } from 'core';
import type { SearchHit } from './search.service.ts';

// The prompt of a chat answer (SRS 8.2). Pure functions, unit-tested in prompt.spec.ts.

// How many excerpts the model reads. More gives it more to go on, but costs tokens (free-tier
// limits), time to the first word, and dilutes the good excerpts with weaker ones.
export const CONTEXT_CHUNKS = 5;

// The system prompt: the rules the model must follow, whatever the question says.
export const CHAT_INSTRUCTIONS = [
  "You are a study tutor. Answer ONLY from the CONTEXT in the message: the student's own notes.",
  'Cite every claim with the page it comes from, in square brackets: [p.4]. Use the page numbers in the CONTEXT tags, one page per tag; for two pages write [p.4] [p.5]. Every sentence that states a fact ends with at least one tag.',
  `If the CONTEXT does not contain the answer, reply exactly "${NOT_IN_NOTES_ANSWER}" and nothing else. Do not use outside knowledge, even if you know the answer.`,
  'Write plain text without Markdown (no **, no #). For several points use a numbered list, one point per line: "1. ...".',
  'Answer in the language of the question.',
].join('\n');

// The answer style, placed after the question: models follow an instruction more reliably when it
// is close to the end of the prompt (the system prompt alone was ignored in a test, 2026-12-11).
export function answerStyle(explainLikeNew: boolean): string {
  return explainLikeNew
    ? // FR-13. "Explain like I'm new": the student is meeting the subject for the first time.
      "Explain like I'm new: short sentences, explain every technical term in plain words, include one everyday analogy, at most 150 words. Still cite every claim."
    : 'Clear and complete, but no longer than the question needs.';
}

// The user message: the excerpts, each tagged with its document and pages, the question, the style.
//   [Source 1] Entropy, p.3-4
//   <text>
export function chatPrompt(question: string, sources: SearchHit[], explainLikeNew = false): string {
  const context = sources
    .map((s, i) => `[Source ${i + 1}] ${s.documentTitle}, ${pageTag(s.pageStart, s.pageEnd)}\n${s.text}`)
    .join('\n\n');
  return `CONTEXT\n${context}\n\nQUESTION\n${question}\n\nANSWER STYLE\n${answerStyle(explainLikeNew)}`;
}

export function pageTag(start: number, end: number): string {
  return start === end ? `p.${start}` : `p.${start}-${end}`;
}

// The question to answer: the text of the last message, which must be the user's.
export function lastQuestion(messages: ChatRequest['messages']): string | undefined {
  const last = messages.at(-1);
  if (last?.role !== 'user') return undefined;
  const text = last.parts
    .filter((part) => part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n')
    .trim();
  return text || undefined;
}

// The pages an answer cites that are not in any of its sources (NFR-3). Should always be empty;
// anything else means the model cited from memory or misread a tag.
export function unsupportedPages(cited: number[], sources: Pick<SearchHit, 'pageStart' | 'pageEnd'>[]): number[] {
  return cited.filter((page) => !sources.some((s) => page >= s.pageStart && page <= s.pageEnd));
}

// Topics that are a document's reference list or links, not study material. Never suggested as
// something to ask about. A name-based guess: good enough for suggestions, not used anywhere else.
export function isReferenceTopic(name: string): boolean {
  return /\b(references?|bibliography|further reading|external (links|resources)|see also|citations?|sources)\b/i.test(name);
}
