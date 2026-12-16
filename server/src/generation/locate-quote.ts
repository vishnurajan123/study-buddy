// Finding where in an excerpt a card or quiz question comes from (Phase 5 checkpoint).
//
// The model names the excerpt it used and copies a short quote from it. The server looks the quote
// up and takes the page from where it sits, instead of trusting the page the model wrote: in the
// NFR-1 check 7 of 50 questions cited the page next to the one holding the fact, because an excerpt
// often spans two pages and the model cannot see where one ends. A quote that is not in the
// excerpt means the item is not grounded in the notes, so it is dropped.

export type LocatableExcerpt = { text: string; pageStart: number; pageEnd: number; pageBreaks: number[] };

// Shorter quotes ("ATP", "2") would match by chance; the instructions ask for 5 to 25 words.
export const QUOTE_MIN_CHARS = 15;
// How much of the quote must be copied word for word, in one piece. Measured on real quizzes
// (2026-12-16): the model quotes faithfully but edits the edges (it adds "..., generating heat",
// starts with "CAM plants fix" where the notes say "and fix", or skips words with "..."), and
// asking for all of it dropped 12 of 50 good questions. 60% still means the words came from the
// excerpt, and their place gives the page.
export const QUOTE_MIN_SHARE = 0.6;

// Compare text the way a reader would: ignore case, runs of spaces and line breaks, the many kinds
// of dash and quotation mark (models write U+2011 non-breaking hyphens), soft hyphens, and the
// punctuation at the ends of the quote. Returns the normalised text and, for each of its
// characters, where it came from in the original.
function normalise(text: string): { norm: string; from: number[] } {
  let norm = '';
  const from: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let ch = text[i]!.normalize('NFKC').toLowerCase();
    if (ch === '­') continue; // soft hyphen
    if (/[‐-―−]/.test(ch)) ch = '-';
    else if (/[‘’‚‛′]/.test(ch)) ch = "'";
    else if (/[“”„‟″]/.test(ch)) ch = '"';
    if (/\s/.test(ch)) {
      if (norm.endsWith(' ') || norm === '') continue;
      ch = ' ';
    }
    norm += ch;
    for (let k = 0; k < ch.length; k++) from.push(i);
  }
  return { norm, from };
}

const trimEnds = (text: string) => text.replace(/^[\s"'.,;:!?()…-]+|[\s"'.,;:!?()…-]+$/g, '');

// Where the quote's longest word-for-word part starts in the excerpt (an offset into the original
// text), or null when that part is under QUOTE_MIN_SHARE of the quote's words or QUOTE_MIN_CHARS.
// "..." in a quote marks skipped words, so a part never spans one.
export function findQuote(excerptText: string, quote: string): number | null {
  const parts = normalise(quote)
    .norm.split(/\.{3}|…/)
    .map((part) => trimEnds(part.trim()).split(' ').filter(Boolean));
  const total = parts.reduce((n, words) => n + words.length, 0);
  const need = Math.ceil(total * QUOTE_MIN_SHARE);
  const { norm, from } = normalise(excerptText);
  // Longest first: the first window found is the best one. A quote is at most ~25 words, an
  // excerpt ~2,000 characters, so trying every window is cheap.
  for (let len = Math.max(...parts.map((w) => w.length), 0); len >= need && len > 0; len--) {
    for (const words of parts) {
      for (let start = 0; start + len <= words.length; start++) {
        const window = trimEnds(words.slice(start, start + len).join(' '));
        if (window.length < QUOTE_MIN_CHARS) continue;
        const at = norm.indexOf(window);
        if (at !== -1) return from[at]!;
      }
    }
  }
  return null;
}

// The page an offset in the excerpt falls on: page_start + the breaks at or before it.
export function pageAt(excerpt: LocatableExcerpt, offset: number): number {
  return excerpt.pageStart + excerpt.pageBreaks.filter((b) => b <= offset).length;
}

// True when the excerpt knows its page breaks: one per page step (a one-page excerpt needs none).
// Chunks made before migration 0008 do not, until their document is processed again.
export function knowsPages(excerpt: LocatableExcerpt): boolean {
  return excerpt.pageBreaks.length === excerpt.pageEnd - excerpt.pageStart;
}

export type Located = { page: number } | { drop: 'quote not in excerpt' | 'page not in excerpt' };

// The page for an item: from its quote when the excerpt knows its pages; otherwise the model's page,
// if it is inside the excerpt. Either way the quote must be in the excerpt.
export function locate(excerpt: LocatableExcerpt, quote: string, modelPage: number): Located {
  const offset = findQuote(excerpt.text, quote);
  if (offset === null) return { drop: 'quote not in excerpt' };
  if (knowsPages(excerpt)) return { page: pageAt(excerpt, offset) };
  if (modelPage >= excerpt.pageStart && modelPage <= excerpt.pageEnd) return { page: modelPage };
  return { drop: 'page not in excerpt' };
}
