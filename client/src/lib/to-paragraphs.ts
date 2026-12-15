// PDF text keeps the line breaks of the printed page, so a sentence can break in the middle.
// For reading, rejoin the lines, and start a new paragraph only where a line ends a sentence
// (".", "?", "!" or ":", maybe followed by a reference like [4]). The words stay exactly as stored.
// Used wherever an excerpt of the notes is shown: the chat's source panel and the cards' source.
export function toParagraphs(text: string): string[] {
  const paragraphs: string[] = [];
  let current = '';
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (!line) continue;
    current = current ? `${current} ${line}` : line;
    if (/[.?!:]["”)]?(\[\d+\])*$/.test(line)) {
      paragraphs.push(current);
      current = '';
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs;
}
