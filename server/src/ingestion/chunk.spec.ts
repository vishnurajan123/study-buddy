import { chunkPages, type ChunkOptions } from './chunk.ts';

// NFR-14 asks for unit tests of chunking. The real tokenizer is tested in
// test/embeddings.e2e-spec.ts; here one word = one token keeps the numbers easy to follow.
const oneTokenPerWord = (maxTokens?: number, overlapTokens?: number): ChunkOptions => ({
  countTokens: () => 1,
  maxTokens,
  overlapTokens,
});
const words = (n: number, prefix = 'w') => Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(' ');

describe('chunkPages', () => {
  it('keeps a short document in one chunk with its page range', () => {
    const chunks = chunkPages(
      [
        { page: 1, text: 'Entropy measures disorder.' },
        { page: 2, text: 'It never decreases in an isolated system.' },
      ],
      oneTokenPerWord(),
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ position: 0, pageStart: 1, pageEnd: 2 });
    // The page break is kept as a blank line, not glued onto the next word.
    expect(chunks[0]!.text).toBe('Entropy measures disorder.\n\nIt never decreases in an isolated system.');
  });

  it('splits long text into chunks of at most maxTokens that overlap', () => {
    const chunks = chunkPages([{ page: 1, text: words(1000) }], oneTokenPerWord(100, 10));
    for (const c of chunks) expect(c.text.split(/\s+/).length).toBeLessThanOrEqual(100);
    // No sentence ends in this text, so each chunk is exactly 100 words and the next starts 10 back.
    expect(chunks[0]!.text.split(' ').at(-1)).toBe('w99');
    expect(chunks[1]!.text.split(' ')[0]).toBe('w90');
    // Every word is in some chunk, and the last chunk ends with the last word.
    expect(chunks.at(-1)!.text.endsWith('w999')).toBe(true);
    expect(chunks.map((c) => c.position)).toEqual(chunks.map((_, i) => i));
  });

  it('prefers to end a chunk at the end of a sentence', () => {
    const text = `${words(85)}. ${words(50, 'x')}`; // a full stop after word 85
    const [first] = chunkPages([{ page: 1, text }], oneTokenPerWord(100, 10));
    expect(first!.text.endsWith('w84.')).toBe(true);
  });

  it('records the first and last page each chunk covers', () => {
    const pages = [1, 2, 3, 4].map((page) => ({ page, text: words(60, `p${page}-`) }));
    const chunks = chunkPages(pages, oneTokenPerWord(100, 10));
    expect(chunks[0]).toMatchObject({ pageStart: 1, pageEnd: 2 });
    expect(chunks.at(-1)!.pageEnd).toBe(4);
    for (const c of chunks) {
      expect(c.text.startsWith(`p${c.pageStart}-`)).toBe(true);
      // One break per page step, each at the first word of its page.
      expect(c.pageBreaks).toHaveLength(c.pageEnd - c.pageStart);
      c.pageBreaks.forEach((offset, k) => expect(c.text.slice(offset).startsWith(`p${c.pageStart + k + 1}-`)).toBe(true));
    }
  });

  it('repeats the offset for a page without text, so later pages keep their numbers', () => {
    const [chunk] = chunkPages([{ page: 3, text: 'Alpha beta.' }, { page: 4, text: '' }, { page: 5, text: 'Gamma delta.' }], oneTokenPerWord());
    expect(chunk).toMatchObject({ pageStart: 3, pageEnd: 5 });
    expect(chunk!.pageBreaks).toHaveLength(2);
    expect(chunk!.pageBreaks[0]).toBe(chunk!.pageBreaks[1]);
    expect(chunk!.text.slice(chunk!.pageBreaks[1]!)).toBe('Gamma delta.');
  });

  it('returns nothing for no text', () => {
    expect(chunkPages([{ page: 1, text: '   ' }], oneTokenPerWord())).toEqual([]);
  });

  it('counts tokens, not words', () => {
    // "big" words cost 10 tokens: only 5 fit in 50, where 50 one-token words would.
    const countTokens = (w: string) => (w.startsWith('big') ? 10 : 1);
    const chunks = chunkPages([{ page: 1, text: words(20, 'big') }], { countTokens, maxTokens: 50, overlapTokens: 10 });
    expect(chunks[0]!.text).toBe('big0 big1 big2 big3 big4');
    expect(chunks[1]!.text.startsWith('big4 ')).toBe(true); // overlap: the last 10 tokens = 1 word
  });

  it('still moves forward when one word is bigger than a whole chunk', () => {
    const countTokens = (w: string) => (w === 'https://example.com/huge' ? 999 : 1);
    const chunks = chunkPages([{ page: 1, text: 'see https://example.com/huge for more' }], { countTokens, maxTokens: 50 });
    expect(chunks.map((c) => c.text)).toEqual(['see', 'https://example.com/huge', 'for more']);
  });
});
