import { hasText, lineKey, removeRepeatedLines } from './clean.ts';

describe('removeRepeatedLines', () => {
  const page = (n: number, body: string) => `Thermodynamics - Lecture 5\n${body}\nPage ${n} of 4`;

  it('removes a header and a numbered footer repeated on most pages', () => {
    const pages = [page(1, 'Entropy.'), page(2, 'Enthalpy.'), page(3, 'Gibbs energy.'), page(4, 'Summary.')];
    expect(removeRepeatedLines(pages)).toEqual(['Entropy.', 'Enthalpy.', 'Gibbs energy.', 'Summary.']);
  });

  it('keeps a repeated line that is not at the top or bottom of the page', () => {
    // Different first and last lines on each page; the same reminder in the middle.
    const pages = [1, 2, 3].map((n) => `Slide ${'ABC'[n - 1]}\nPoint ${'XYZ'[n - 1]}\nRemember: entropy never decreases.\nNote ${'QRS'[n - 1]}\nEnd ${'JKL'[n - 1]}`);
    expect(removeRepeatedLines(pages)).toEqual(pages);
  });

  it('keeps lines that repeat on fewer than half of the pages', () => {
    const pages = ['Lab notes\nA', 'Lab notes\nB', 'C', 'D', 'E', 'F'];
    expect(removeRepeatedLines(pages)).toEqual(pages);
  });

  it('does nothing with fewer than 3 pages', () => {
    const pages = [page(1, 'A'), page(2, 'B')];
    expect(removeRepeatedLines(pages)).toEqual(pages);
  });

  it('lineKey ignores numbers, case and spacing', () => {
    expect(lineKey('  Page 3   of 48 ')).toBe(lineKey('page 12 of 48'));
  });
});

describe('hasText', () => {
  it('needs a few letters', () => {
    expect(hasText('')).toBe(false);
    expect(hasText('  12  \n -- ')).toBe(false); // a page number alone
    expect(hasText('Entropy')).toBe(true);
    expect(hasText('Энтропия')).toBe(true); // any alphabet counts
  });
});
