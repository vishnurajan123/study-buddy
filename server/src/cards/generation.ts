import { languageReminder } from '../generation/language.ts';
import { locate } from '../generation/locate-quote.ts';
import { CARD_BACK_MAX_CHARS, CARD_FRONT_MAX_CHARS, type CardGeneration } from 'core';

// The pure parts of making flashcards for one topic (FR-15, SRS 8.3): which excerpts the model
// reads, the prompt, and checking every card it answers. No network, so all unit-tested.

export type ExcerptForCards = { id: string; text: string; pageStart: number; pageEnd: number; pageBreaks: number[] };
export type CleanCard = { chunkId: string; front: string; back: string; sourcePage: number };
export type DropReason = 'no such excerpt' | 'quote not in excerpt' | 'page not in excerpt' | 'empty side' | 'too long' | 'duplicate' | 'over the limit';

// Unlike topics, cards need the full text: an answer can only be checked against what the model
// read. Budget for Groq's free tier (8,000 tokens a minute, about 3 characters a token, measured in
// step 1): 12,000 characters of excerpts is about 4,000 tokens, leaving room for the instructions
// and about 12 cards in the answer.
export const CARD_PROMPT_BUDGET_CHARS = 12_000;
export const CARDS_PER_EXCERPT = 2;
export const CARDS_MIN = 3;
export const CARDS_MAX = 12;

// A topic's excerpts that fit the budget. All of them for a small topic; for a big one, an evenly
// spaced sample, so the cards cover the whole topic and not just its start. Whole excerpts only:
// a card's page is checked against the excerpt it names, so the model must see all of it.
export function pickExcerpts<T extends { text: string }>(excerpts: T[], budget = CARD_PROMPT_BUDGET_CHARS): T[] {
  const total = excerpts.reduce((sum, e) => sum + e.text.length, 0);
  if (total <= budget) return excerpts;
  const fit = Math.max(1, Math.floor(budget / (total / excerpts.length))); // by average length
  const picked = Array.from({ length: fit }, (_, k) => excerpts[Math.floor((k * excerpts.length) / fit)]!);
  // Lengths vary: drop from the end until the sample really fits (always keep one).
  while (picked.length > 1 && picked.reduce((sum, e) => sum + e.text.length, 0) > budget) picked.pop();
  return picked;
}

// How many cards to ask for: about 2 per excerpt, 3 to 12.
export function cardCount(excerptCount: number): number {
  return Math.min(CARDS_MAX, Math.max(CARDS_MIN, excerptCount * CARDS_PER_EXCERPT));
}

export function cardInstructions(count: number): string {
  return [
    "You write flashcards for a student revising their own notes.",
    `Make up to ${count} flashcards from the numbered excerpts; fewer if the excerpts hold less worth testing.`,
    'Each card tests one fact, definition, cause, process step or relationship that matters for understanding the topic.',
    'The front is a question that makes sense on its own, without the notes: never "according to the excerpt" or "in this text".',
    'The back answers it in 1 to 3 short sentences, using only what the excerpt says. No outside knowledge.',
    'Skip reference lists, citations, author names of sources, URLs, and figure captions: they are not study material.',
    'No two cards may ask the same thing.',
    "For each card give the number of the excerpt it comes from, the page where its answer is written, within that excerpt's pages, and a quote: 5 to 25 words copied exactly from the excerpt, the words that hold the answer.",
    'Write in the language of the excerpts.',
  ].join(' ');
}

export function cardPrompt(topic: { name: string; summary: string }, documentTitle: string, excerpts: ExcerptForCards[]): string {
  const blocks = excerpts.map((e, i) => `[Excerpt ${i + 1}] (${pageLabel(e)})\n${e.text.trim()}`);
  return `Topic: "${topic.name}": ${topic.summary}\nDocument: "${documentTitle}"\n\n${blocks.join('\n\n')}\n\n${languageReminder(excerpts.map((e) => e.text))}`;
}

function pageLabel(e: { pageStart: number; pageEnd: number }): string {
  return e.pageStart === e.pageEnd ? `page ${e.pageStart}` : `pages ${e.pageStart}-${e.pageEnd}`;
}

// NFR-7: nothing the model makes reaches the student unchecked. Every card must name an excerpt
// that was in the prompt, quote that excerpt, and have two non-empty sides within the limits. Its
// page comes from where the quote sits (locate-quote.ts), not from the model. Bad cards are
// dropped one by one (and counted, for the log); the good ones are kept. `corrected` counts the
// pages the model got wrong.
export function cleanCards(
  answer: CardGeneration,
  excerpts: ExcerptForCards[],
  max: number,
): { cards: CleanCard[]; dropped: Partial<Record<DropReason, number>>; corrected: number; unquoted: string[] } {
  const cards: CleanCard[] = [];
  const dropped: Partial<Record<DropReason, number>> = {};
  const seen = new Set<string>();
  const drop = (reason: DropReason) => (dropped[reason] = (dropped[reason] ?? 0) + 1);
  let corrected = 0;
  const unquoted: string[] = [];

  for (const card of answer.cards) {
    const excerpt = Number.isInteger(card.excerpt) ? excerpts[card.excerpt - 1] : undefined; // numbered from 1
    if (!excerpt) { drop('no such excerpt'); continue; }
    const located = locate(excerpt, card.quote, card.page);
    if ('drop' in located) {
      drop(located.drop);
      if (located.drop === 'quote not in excerpt') unquoted.push(card.quote); // logged, to see why quotes miss
      continue;
    }
    const front = tidy(card.front);
    const back = tidy(card.back);
    if (!front || !back) { drop('empty side'); continue; }
    if (front.length > CARD_FRONT_MAX_CHARS || back.length > CARD_BACK_MAX_CHARS) { drop('too long'); continue; }
    const key = front.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (seen.has(key)) { drop('duplicate'); continue; }
    if (cards.length >= max) { drop('over the limit'); continue; }
    seen.add(key);
    if (located.page !== card.page) corrected++;
    cards.push({ chunkId: excerpt.id, front, back, sourcePage: located.page });
  }
  return { cards, dropped, corrected, unquoted };
}

// Models copy habits from chat: page tags like [p.4] or 【p.4】 inside a card. The card shows its
// page itself, so they are removed, with the extra spaces.
const PAGE_TAG = /\s*[[【]\s*pp?\.\s*[\d\s,\-–]+[\]】]/g;
function tidy(text: string): string {
  return text.replace(PAGE_TAG, '').replace(/\s+/g, ' ').trim();
}
