import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makePdf } from '../../test/fixtures/make-pdf.ts';
import { UnreadableDocumentError, extractPages, splitIntoPages } from './extract.ts';

// Real .docx files: mammoth ships its own test documents.
const mammothDir = dirname(createRequire(import.meta.url).resolve('mammoth/package.json'));
const docx = (name: string) => readFileSync(join(mammothDir, 'test', 'test-data', name));

describe('extractPages', () => {
  it('reads a PDF page by page, a blank page as ""', async () => {
    const pdf = makePdf([['Entropy (S) always increases.'], [], ['Second law.']]);
    expect(await extractPages(pdf, 'pdf')).toEqual(['Entropy (S) always increases.', '', 'Second law.']);
  });

  it('reports a damaged PDF as unreadable', async () => {
    const broken = Buffer.from('%PDF-1.4\nthis is not really a pdf');
    await expect(extractPages(broken, 'pdf')).rejects.toBeInstanceOf(UnreadableDocumentError);
  });

  it('reads a Word file', async () => {
    expect(await extractPages(docx('single-paragraph.docx'), 'docx')).toEqual(['Walking on imported air']);
  });

  it('reports a fake Word file (a ZIP header and nothing else) as unreadable', async () => {
    const fake = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60, 1)]);
    await expect(extractPages(fake, 'docx')).rejects.toBeInstanceOf(UnreadableDocumentError);
  });

  it('reads text, dropping a byte order mark and Windows line endings', async () => {
    const txt = Buffer.from('﻿First paragraph.\r\n\r\nSecond paragraph.', 'utf8');
    expect(await extractPages(txt, 'txt')).toEqual(['First paragraph.\n\nSecond paragraph.']);
  });
});

describe('splitIntoPages', () => {
  it('fills pages with whole paragraphs up to the limit', () => {
    const para = 'x'.repeat(40);
    const pages = splitIntoPages([para, para, para, para].join('\n\n'), 100);
    expect(pages).toEqual([`${para}\n\n${para}`, `${para}\n\n${para}`]);
  });

  it('cuts a paragraph longer than a page at a space', () => {
    const long = Array.from({ length: 30 }, () => 'word').join(' '); // 149 characters
    const pages = splitIntoPages(long, 60);
    for (const p of pages) expect(p.length).toBeLessThanOrEqual(60);
    expect(pages.join(' ')).toBe(long);
  });

  it('gives one empty page for no text', () => {
    expect(splitIntoPages(' \n\n ')).toEqual(['']);
  });
});
