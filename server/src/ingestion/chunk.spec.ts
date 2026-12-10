import { chunkPages } from './chunk.ts';

// NFR-14 asks for unit tests of chunking.
const words = (n: number, prefix = 'w') => Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(' ');

describe('chunkPages', () => {
  it('keeps a short document in one chunk with its page range', () => {
    const chunks = chunkPages([
      { page: 1, text: 'Entropy measures disorder.' },
      { page: 2, text: 'It never decreases in an isolated system.' },
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ position: 0, pageStart: 1, pageEnd: 2 });
    // The page break is kept as a blank line, not glued onto the next word.
    expect(chunks[0]!.text).toBe('Entropy measures disorder.\n\nIt never decreases in an isolated system.');
  });

  it('splits long text into chunks of at most `size` words that overlap', () => {
    const chunks = chunkPages([{ page: 1, text: words(1000) }], 100, 10);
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
    const [first] = chunkPages([{ page: 1, text }], 100, 10);
    expect(first!.text.endsWith('w84.')).toBe(true);
  });

  it('records the first and last page each chunk covers', () => {
    const pages = [1, 2, 3, 4].map((page) => ({ page, text: words(60, `p${page}-`) }));
    const chunks = chunkPages(pages, 100, 10);
    expect(chunks[0]).toMatchObject({ pageStart: 1, pageEnd: 2 });
    expect(chunks.at(-1)!.pageEnd).toBe(4);
    for (const c of chunks) {
      expect(c.text.startsWith(`p${c.pageStart}-`)).toBe(true);
    }
  });

  it('returns nothing for no text', () => {
    expect(chunkPages([{ page: 1, text: '   ' }])).toEqual([]);
  });
});
