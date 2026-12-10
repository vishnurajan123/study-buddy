import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import type { DocumentSource } from 'core';

// Step 1 of processing: the file's bytes -> its text, one string per page (FR-4).
//
// - PDF: real pages, from unpdf (a server-side build of Mozilla's pdf.js, the PDF reader in Firefox).
// - DOCX, TXT, pasted notes: these have no fixed pages (a Word page depends on font, margins and
//   printer). Citations need something to point at, so we cut the text into "pages" of about
//   PSEUDO_PAGE_CHARS characters, on paragraph boundaries.

export const PSEUDO_PAGE_CHARS = 3000;

// A problem with the file itself (damaged, password-protected, not really a DOCX). Retrying
// cannot fix it, so the document fails at once with this message for the student.
export class UnreadableDocumentError extends Error {}

export async function extractPages(file: Buffer, source: DocumentSource): Promise<string[]> {
  switch (source) {
    case 'pdf':
      return extractPdfPages(file);
    case 'docx':
      return splitIntoPages(await extractDocxText(file));
    case 'txt':
    case 'paste':
      return splitIntoPages(decodeText(file));
  }
}

async function extractPdfPages(file: Buffer): Promise<string[]> {
  let pdf;
  try {
    // pdf.js wants a plain Uint8Array it may take over; Uint8Array.from copies the Buffer.
    pdf = await getDocumentProxy(Uint8Array.from(file));
    const { text } = await extractText(pdf, { mergePages: false }); // string[]: one entry per page
    return text;
  } catch (err) {
    throw new UnreadableDocumentError('This PDF could not be read. It may be damaged or password-protected.', {
      cause: err,
    });
  } finally {
    await pdf?.loadingTask.destroy(); // free pdf.js's memory for this document
  }
}

async function extractDocxText(file: Buffer): Promise<string> {
  try {
    // Raw text only: headings, lists and tables become plain paragraphs separated by blank lines.
    const { value } = await mammoth.extractRawText({ buffer: file });
    return value;
  } catch (err) {
    throw new UnreadableDocumentError('This Word file could not be read. It may be damaged; try saving it again.', {
      cause: err,
    });
  }
}

function decodeText(file: Buffer): string {
  // Non-fatal decoding: a stray invalid byte becomes "�" instead of failing the whole file.
  // \uFEFF is the "byte order mark" some editors (Notepad) put at the start of UTF-8 files.
  return new TextDecoder('utf-8').decode(file).replace(/^\uFEFF/, '');
}

// Cuts text into pages of at most `max` characters, keeping paragraphs whole where possible.
export function splitIntoPages(text: string, max = PSEUDO_PAGE_CHARS): string[] {
  const paragraphs = text
    .replace(/\r\n?/g, '\n') // Windows (\r\n) and old Mac (\r) line endings -> \n
    .split(/\n\s*\n/) // a blank line separates paragraphs
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => (p.length > max ? splitLongParagraph(p, max) : [p]));

  const pages: string[] = [];
  let current = '';
  for (const paragraph of paragraphs) {
    if (current && current.length + 2 + paragraph.length > max) {
      pages.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current) pages.push(current);
  return pages.length ? pages : ['']; // no text at all: one empty page, reported as "no text"
}

// A paragraph longer than a page: cut at the last space before the limit.
function splitLongParagraph(paragraph: string, max: number): string[] {
  const pieces: string[] = [];
  let rest = paragraph;
  while (rest.length > max) {
    const cut = rest.lastIndexOf(' ', max);
    const at = cut > max / 2 ? cut : max; // no space in the second half: cut mid-word
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}
