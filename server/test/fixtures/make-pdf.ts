// Builds a small, valid PDF for tests: one page per entry, each a list of text lines.
// An empty list makes a page with no text, which is what a scanned page looks like to a text extractor.
//
// A PDF is a list of numbered "objects" (catalog, page tree, pages, font, content streams) plus a
// cross-reference table giving each object's byte offset. Content streams hold drawing commands:
// BT ... ET = a text block, Tf = font and size, Td = move, TL = line height, Tj = show text,
// T* = next line.
export function makePdf(pages: string[][]): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body); // push returns the new length = this object's number (1-based)

  const catalog = add(''); // filled in below, once the page tree's number is known
  const pageTree = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageIds = pages.map((lines) => {
    const text = lines.map((line, i) => `${i ? 'T* ' : ''}(${escape(line)}) Tj`).join(' ');
    const stream = lines.length ? `BT /F1 12 Tf 14 TL 72 720 Td ${text} ET` : '';
    const content = add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
    return add(
      `<< /Type /Page /Parent ${pageTree} 0 R /MediaBox [0 0 612 792] ` +
        `/Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`,
    );
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pageTree} 0 R >>`;
  objects[pageTree - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

// In a PDF string, ( ) and \ must be escaped.
function escape(text: string): string {
  return text.replace(/[\\()]/g, (c) => `\\${c}`);
}
