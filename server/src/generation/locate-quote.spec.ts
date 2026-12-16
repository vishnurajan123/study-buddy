import { findQuote, knowsPages, locate, pageAt, type LocatableExcerpt } from './locate-quote.ts';

// "Page three text. " starts page 3; page 4 starts at the offset of "Glycolysis".
const text = 'Page three text about respiration.\n\nGlycolysis splits glucose into two pyruvate molecules in the cytosol.';
const excerpt: LocatableExcerpt = { text, pageStart: 3, pageEnd: 4, pageBreaks: [text.indexOf('Glycolysis')] };

describe('findQuote', () => {
  it('finds an exact quote', () => {
    expect(findQuote(text, 'splits glucose into two pyruvate')).toBe(text.indexOf('splits'));
  });

  it('ignores case, spacing, line breaks, dash and quote styles, and end punctuation', () => {
    const notes = 'The so-called “light\nreactions”   make ATP­ and NADPH.';
    expect(findQuote(notes, '"Light reactions" make ATP and NADPH')).toBe(notes.indexOf('light')); // the quote's own quotation marks are trimmed
    expect(findQuote('A non-breaking hyphen in sub-cellular parts', 'non‑breaking hyphen in sub‑cellular')).toBe(2);
    expect(findQuote(text, '...splits glucose into two pyruvate molecules.')).toBe(text.indexOf('splits'));
  });

  it('accepts a quote whose edges the model edited, if most of it is word for word (real misses)', () => {
    const notes = 'In the membrane it short circuits the coupling between the electron transport chain and\nATP synthesis. The energy is lost.';
    expect(findQuote(notes, 'it short circuits the coupling between the electron transport chain and ATP synthesis, generating heat')).toBe(notes.indexOf('it short'));
    const cam = 'CAM plants have a different leaf anatomy from C3 plants, and fix the CO2 at night, when their stomata are open.';
    expect(findQuote(cam, 'CAM plants fix the CO2 at night, when their stomata are open')).toBe(cam.indexOf('fix the'));
  });

  it('treats "..." as skipped words: no part spans it', () => {
    const notes = 'The ratios appear to be 2.5 and 1.5 respectively, not 3 and 2.';
    expect(findQuote(notes, 'ratios ... appear to be 2.5 and 1.5 respectively')).toBe(notes.indexOf('appear'));
    expect(findQuote(notes, 'The ratios ... are thought to be about 4 and 3')).toBeNull(); // the copied part is too small
  });

  it('refuses a quote that is mostly made up, even when a few words are in the notes', () => {
    expect(findQuote(text, 'Glycolysis splits sugar slowly when oxygen and light are both absent')).toBeNull();
  });

  it('refuses a quote that is not there, or too short to mean anything', () => {
    expect(findQuote(text, 'splits fructose into four lactate')).toBeNull();
    // Where, not whether: one changed word still places the quote (the question's facts are checked elsewhere).
    expect(findQuote(text, 'splits fructose into two pyruvate')).toBe(text.indexOf('into two'));
    expect(findQuote(text, 'glucose')).toBeNull();
  });
});

describe('pageAt and knowsPages', () => {
  it('counts the page breaks before an offset', () => {
    expect(pageAt(excerpt, 0)).toBe(3);
    expect(pageAt(excerpt, text.indexOf('Glycolysis'))).toBe(4);
    expect(pageAt({ text: 'x', pageStart: 3, pageEnd: 5, pageBreaks: [10, 10] }, 12)).toBe(5); // page 4 was empty
  });

  it('knows the pages when there is one break per page step', () => {
    expect(knowsPages(excerpt)).toBe(true);
    expect(knowsPages({ ...excerpt, pageStart: 4 })).toBe(false); // one page, but a break
    expect(knowsPages({ ...excerpt, pageBreaks: [] })).toBe(false); // made before migration 0008
    expect(knowsPages({ text, pageStart: 2, pageEnd: 2, pageBreaks: [] })).toBe(true);
  });
});

describe('locate', () => {
  it('takes the page from the quote, whatever page the model wrote', () => {
    expect(locate(excerpt, 'splits glucose into two pyruvate', 3)).toEqual({ page: 4 });
    expect(locate(excerpt, 'Page three text about respiration', 4)).toEqual({ page: 3 });
  });

  it('drops an item whose quote is not in the excerpt', () => {
    expect(locate(excerpt, 'oxygen is the final electron acceptor', 4)).toEqual({ drop: 'quote not in excerpt' });
  });

  it('falls back to the model page, checked, when the excerpt does not know its pages', () => {
    const old = { ...excerpt, pageBreaks: [] };
    expect(locate(old, 'splits glucose into two pyruvate', 3)).toEqual({ page: 3 });
    expect(locate(old, 'splits glucose into two pyruvate', 9)).toEqual({ drop: 'page not in excerpt' });
  });
});
