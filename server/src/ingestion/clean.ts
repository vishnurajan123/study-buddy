// Step 2 of processing: remove headers and footers that repeat on most pages (SRS 8.1).
// "Thermodynamics - Lecture 5" at the top of every slide, or "Page 3 of 48" at the bottom, would
// otherwise end up in many chunks and match every search for "thermodynamics".
//
// A line is a header/footer when it is among the first or last EDGE_LINES lines of a page and the
// same line (numbers ignored, so "Page 3" = "Page 4") is there on at least half of the pages.
// Only PDFs have real pages, so only PDFs are cleaned.

const EDGE_LINES = 2;
const MIN_PAGES = 3; // with 1 or 2 pages, "repeats on most pages" means nothing

// "Page 3 of 48" and "Page 4 of 48" -> "page # of #"
export function lineKey(line: string): string {
  return line.trim().toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
}

export function removeRepeatedLines(pages: string[]): string[] {
  if (pages.length < MIN_PAGES) return pages;

  const linesPerPage = pages.map((page) => page.split('\n'));

  // On how many pages does each edge-line key appear?
  const pagesWithKey = new Map<string, number>();
  for (const lines of linesPerPage) {
    const keys = new Set(edgeIndexes(lines).map((i) => lineKey(lines[i]!)));
    for (const key of keys) if (key) pagesWithKey.set(key, (pagesWithKey.get(key) ?? 0) + 1);
  }
  const threshold = Math.max(MIN_PAGES, Math.ceil(pages.length / 2));
  const repeated = new Set([...pagesWithKey].filter(([, count]) => count >= threshold).map(([key]) => key));
  if (repeated.size === 0) return pages;

  return linesPerPage.map((lines) => {
    const edges = new Set(edgeIndexes(lines));
    return lines
      .filter((line, i) => !(edges.has(i) && repeated.has(lineKey(line))))
      .join('\n')
      .trim();
  });
}

// Indexes of the first and last EDGE_LINES non-blank lines of a page.
function edgeIndexes(lines: string[]): number[] {
  const nonBlank = lines.flatMap((line, i) => (line.trim() ? [i] : []));
  return [...new Set([...nonBlank.slice(0, EDGE_LINES), ...nonBlank.slice(-EDGE_LINES)])];
}

// FR-6: a page "has text" when it has at least a few letters. A scanned page (an image of text)
// gives no letters at all; page numbers and stray symbols are not text a student can learn from.
export function hasText(page: string): boolean {
  return (page.match(/\p{L}/gu)?.length ?? 0) >= 3;
}
