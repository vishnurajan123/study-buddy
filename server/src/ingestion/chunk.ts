// Step 3 of processing: split the pages into chunks (SRS 8.1).
//
// Why chunks: search (Phase 4) finds the few pieces of text that answer a question and gives only
// those to the AI. A piece must be big enough to hold a whole idea and small enough that a search
// hit is precise. The SRS asks for about 500 tokens with 50 tokens of overlap.
//
// Tokens: models read text as "tokens", pieces of words (English: about 1.3 tokens per word).
// We count words, which is close enough here: 350 words is about 455 tokens. That stays under the
// 512-token input limit of the embedding model in step 3 (bge-small-en-v1.5), which would
// otherwise silently ignore the end of a chunk. Step 3 checks this with the model's real tokenizer.
//
// Overlap: each chunk repeats the last OVERLAP_WORDS words of the previous one, so a sentence cut
// at a chunk border is still whole in one of the two.

export const CHUNK_WORDS = 350;
export const OVERLAP_WORDS = 40;

export type PageText = { page: number; text: string };
export type ChunkDraft = { position: number; pageStart: number; pageEnd: number; text: string };

type Word = { text: string; page: number }; // text includes the whitespace after the word

export function chunkPages(pages: PageText[], size = CHUNK_WORDS, overlap = OVERLAP_WORDS): ChunkDraft[] {
  // Every word, with the page it came from: that is how a chunk knows its page_start/page_end.
  const words: Word[] = [];
  for (const { page, text } of pages) {
    const pageWords = text.match(/\S+\s*/g) ?? []; // a word and the spaces/newlines after it
    if (pageWords.length) pageWords[pageWords.length - 1] = `${pageWords.at(-1)!.trimEnd()}\n\n`; // page break
    for (const w of pageWords) words.push({ text: w, page });
  }

  const chunks: ChunkDraft[] = [];
  let start = 0;
  while (start < words.length) {
    let end = Math.min(start + size, words.length);
    if (end < words.length) end = endAtSentence(words, start, end, size);

    const slice = words.slice(start, end);
    chunks.push({
      position: chunks.length,
      pageStart: slice[0]!.page,
      pageEnd: slice.at(-1)!.page,
      text: slice
        .map((w) => w.text)
        .join('')
        .trim(),
    });

    if (end >= words.length) break;
    start = Math.max(end - overlap, start + 1); // always move forward, even with a huge overlap
  }
  return chunks;
}

// Prefer to end a chunk after a full stop, looking back at most a quarter of the chunk.
// No sentence end in that range (a long list, a formula): cut at the word limit.
function endAtSentence(words: Word[], start: number, end: number, size: number): number {
  const earliest = end - Math.floor(size / 4);
  for (let i = end; i > earliest && i > start + 1; i--) {
    if (/[.!?]["')\]]?$/.test(words[i - 1]!.text.trimEnd())) return i;
  }
  return end;
}
