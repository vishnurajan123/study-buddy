import { CARD_FRONT_MAX_CHARS } from 'core';
import { cardCount, cardPrompt, cleanCards, pickExcerpts, type ExcerptForCards } from './generation.ts';

const excerpt = (n: number, pageStart: number, pageEnd = pageStart, text = `Text of excerpt ${n}.`, pageBreaks: number[] = []): ExcerptForCards => ({
  id: `chunk-${n}`,
  text,
  pageStart,
  pageEnd,
  pageBreaks,
});
// Excerpt 1 is page 3; excerpt 2 spans pages 4-5, with page 5 starting at "NADH".
const two = 'ATP is the energy currency of the cell.\n\nNADH carries electrons to the chain.';
const QUOTES: Record<number, string> = { 1: 'happens in the cytosol of the cell', 2: 'NADH carries electrons to the chain' };
const card = (front: string, excerptNo: number, page: number, back = 'An answer.', quote = QUOTES[excerptNo] ?? 'not in any excerpt at all') => ({
  front,
  back,
  excerpt: excerptNo,
  page,
  quote,
});

describe('pickExcerpts', () => {
  it('keeps every excerpt of a small topic', () => {
    const all = [excerpt(1, 1), excerpt(2, 2)];
    expect(pickExcerpts(all)).toEqual(all);
  });

  it('samples a big topic evenly from start to end, within the budget', () => {
    const all = Array.from({ length: 26 }, (_, i) => excerpt(i, i + 1, i + 1, 'x'.repeat(1800)));
    const picked = pickExcerpts(all);
    expect(picked.reduce((sum, e) => sum + e.text.length, 0)).toBeLessThanOrEqual(12_000);
    expect(picked.length).toBe(6);
    expect(picked[0]).toBe(all[0]);
    expect(picked.at(-1)!.pageStart).toBeGreaterThan(18); // reaches the end of the topic
  });

  it('keeps one excerpt even if it alone is over the budget', () => {
    expect(pickExcerpts([excerpt(1, 1, 1, 'x'.repeat(20_000)), excerpt(2, 2)], 12_000)).toHaveLength(1);
  });
});

describe('cardCount', () => {
  it('asks for about 2 cards per excerpt, 3 to 12', () => {
    expect([1, 3, 5, 9].map(cardCount)).toEqual([3, 6, 10, 12]);
  });
});

describe('cardPrompt', () => {
  it('numbers the excerpts from 1 with their pages, under the topic', () => {
    const prompt = cardPrompt({ name: 'Glycolysis', summary: 'Splitting glucose.' }, 'Bio.pdf', [excerpt(7, 3), excerpt(8, 4, 5)]);
    expect(prompt).toContain('Topic: "Glycolysis": Splitting glucose.');
    expect(prompt).toContain('[Excerpt 1] (page 3)\nText of excerpt 7.');
    expect(prompt).toContain('[Excerpt 2] (pages 4-5)\nText of excerpt 8.');
  });
});

describe('cleanCards', () => {
  const excerpts = [excerpt(1, 3, 3, 'Glycolysis happens in the cytosol of the cell.'), excerpt(2, 4, 5, two, [two.indexOf('NADH')])];

  it('keeps good cards with their excerpt and page', () => {
    const { cards, dropped, corrected } = cleanCards({ cards: [card('What does NADH do?', 2, 5, 'Carries electrons.')] }, excerpts, 10);
    expect(cards).toEqual([{ chunkId: 'chunk-2', front: 'What does NADH do?', back: 'Carries electrons.', sourcePage: 5 }]);
    expect(dropped).toEqual({});
    expect(corrected).toBe(0);
  });

  it('takes the page from where the quote sits, not from the model (NFR-1)', () => {
    const { cards, corrected } = cleanCards(
      { cards: [card('What is ATP?', 2, 5, 'The energy currency.', 'ATP is the energy currency of the cell'), card('Where?', 1, 4)] },
      excerpts,
      10,
    );
    expect(cards.map((c) => c.sourcePage)).toEqual([4, 3]);
    expect(corrected).toBe(2);
  });

  it('drops a card whose excerpt does not exist or that does not quote it (NFR-7)', () => {
    const { cards, dropped } = cleanCards(
      { cards: [card('A?', 0, 3), card('B?', 3, 3), card('C?', 1.5, 3), card('D?', 1, 3, 'x', 'mitochondria make most of the ATP'), card('F?', 2, 5)] },
      excerpts,
      10,
    );
    expect(cards.map((c) => c.front)).toEqual(['F?']);
    expect(dropped).toEqual({ 'no such excerpt': 3, 'quote not in excerpt': 1 });
  });

  it('keeps the model page, if inside the excerpt, when the excerpt does not know its page breaks', () => {
    const old = [excerpts[0]!, { ...excerpts[1]!, pageBreaks: [] }]; // made before migration 0008
    const { cards, dropped } = cleanCards({ cards: [card('A?', 2, 4), card('B?', 2, 7)] }, old, 10);
    expect(cards.map((c) => [c.front, c.sourcePage])).toEqual([['A?', 4]]);
    expect(dropped).toEqual({ 'page not in excerpt': 1 });
  });

  it('drops empty, too long and repeated cards, and stops at the limit', () => {
    const { cards, dropped } = cleanCards(
      {
        cards: [
          card('  ', 1, 3),
          card('x'.repeat(CARD_FRONT_MAX_CHARS + 1), 1, 3),
          card('What is ATP?', 1, 3),
          card('what is ATP ?', 2, 5), // the same question
          card('What is NADH?', 1, 3),
          card('What is FADH2?', 1, 3),
        ],
      },
      excerpts,
      2,
    );
    expect(cards.map((c) => c.front)).toEqual(['What is ATP?', 'What is NADH?']);
    expect(dropped).toEqual({ 'empty side': 1, 'too long': 1, duplicate: 1, 'over the limit': 1 });
  });

  it('removes page tags the model copied from chat answers', () => {
    const { cards } = cleanCards({ cards: [card('Where is it made? [p.3]', 1, 3, 'In the cytosol 【p.3】.')] }, excerpts, 10);
    expect(cards[0]).toMatchObject({ front: 'Where is it made?', back: 'In the cytosol.' });
  });
});
