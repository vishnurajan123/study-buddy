// Step 3 of processing: split the pages into chunks (SRS 8.1).
//
// Why chunks: search (Phase 4) finds the few pieces of text that answer a question and gives only
// those to the AI. A piece must be big enough to hold a whole idea and small enough that a search
// hit is precise. The SRS asks for about 500 tokens with 50 tokens of overlap.
//
// Tokens: models read text as "tokens", pieces of words ("acetyl-CoA" is 6 tokens, "the" is 1).
// The embedding model (bge-small-en-v1.5) reads at most 512 tokens and silently ignores the rest,
// so a chunk must fit. Words are a poor estimate: 350 words of biochemistry notes measured 782
// tokens. So chunks are measured with the model's own tokenizer (countTokens, from
// EmbeddingService): the limit is exact, whatever the subject.
//
// Overlap: each chunk repeats the last ~OVERLAP_TOKENS tokens of the previous one, so a sentence
// cut at a chunk border is still whole in one of the two.

export const CHUNK_TOKENS = 480; // + the 2 special tokens the model adds = 482, under its 512
export const OVERLAP_TOKENS = 50;

export type PageText = { page: number; text: string };
// pageBreaks: offsets in `text` where each next page starts (see chunks.page_breaks in schema.ts).
export type ChunkDraft = { position: number; pageStart: number; pageEnd: number; text: string; pageBreaks: number[] };
export type ChunkOptions = {
  countTokens: (word: string) => number; // tokens in one word (no special tokens)
  maxTokens?: number;
  overlapTokens?: number;
};

type Word = { text: string; page: number; tokens: number }; // text includes the whitespace after it

export function chunkPages(pages: PageText[], options: ChunkOptions): ChunkDraft[] {
  const { countTokens, maxTokens = CHUNK_TOKENS, overlapTokens = OVERLAP_TOKENS } = options;

  // Every word, with its page and token count: that is how a chunk knows its pages and its size.
  // The tokenizer splits text at spaces before anything else, so the tokens of a text are the sum
  // of the tokens of its words.
  const words: Word[] = [];
  for (const { page, text } of pages) {
    const pageWords = text.match(/\S+\s*/g) ?? []; // a word and the spaces/newlines after it
    if (pageWords.length) pageWords[pageWords.length - 1] = `${pageWords.at(-1)!.trimEnd()}\n\n`; // page break
    for (const w of pageWords) words.push({ text: w, page, tokens: countTokens(w.trim()) });
  }

  const chunks: ChunkDraft[] = [];
  let start = 0;
  while (start < words.length) {
    // Take words while they fit. At least one, so a single giant "word" (a long URL) cannot stall us.
    let end = start + 1;
    let tokens = words[start]!.tokens;
    while (end < words.length && tokens + words[end]!.tokens <= maxTokens) tokens += words[end++]!.tokens;
    if (end < words.length) end = endAtSentence(words, start, end);

    const slice = words.slice(start, end);
    chunks.push({ position: chunks.length, pageStart: slice[0]!.page, pageEnd: slice.at(-1)!.page, ...joinWords(slice) });
    if (end >= words.length) break;

    // Next chunk: step back over the last words until they hold about overlapTokens.
    let next = end;
    for (let carried = 0; next > start + 1 && carried + words[next - 1]!.tokens <= overlapTokens; next--) {
      carried += words[next - 1]!.tokens;
    }
    start = next;
  }
  return chunks;
}

// The chunk's text, and where each next page starts in it: one offset per page step, so a jump
// from page 3 to page 5 (page 4 had no text) records the same offset twice.
function joinWords(slice: Word[]): { text: string; pageBreaks: number[] } {
  let text = '';
  const pageBreaks: number[] = [];
  for (const [i, w] of slice.entries()) {
    const step = i === 0 ? 0 : w.page - slice[i - 1]!.page;
    for (let k = 0; k < step; k++) pageBreaks.push(text.length);
    text += w.text;
  }
  // Only the end is trimmed: a word never starts with a space, so the offsets stay right.
  return { text: text.trimEnd(), pageBreaks };
}

// Prefer to end a chunk after a full stop, looking back at most a quarter of the chunk's words.
// No sentence end in that range (a long list, a formula): cut where the size limit fell.
function endAtSentence(words: Word[], start: number, end: number): number {
  const earliest = end - Math.floor((end - start) / 4);
  for (let i = end; i > earliest && i > start + 1; i--) {
    if (/[.!?]["')\]]?$/.test(words[i - 1]!.text.trimEnd())) return i;
  }
  return end;
}
