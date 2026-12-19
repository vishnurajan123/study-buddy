// Is a chunk a reference list (a bibliography), not study material?
//
// Found in the Phase 6 checkpoint: Wikipedia PDFs end in pages of references, the topics model
// made them a topic of their own ("References"), and a practice quiz for that topic asked for DOIs
// and publication years. The cards and quiz prompts already say "skip reference lists", but that
// cannot help when every excerpt the model is given is one.
//
// So ingestion leaves these chunks out of topics. With no topic, a chunk never reaches the cards
// or quiz prompts (both read a topic's chunks). It stays searchable: "who wrote the 2008 paper on
// photosynthesis?" can still be answered and cited in chat.
//
// The rule counts things that appear in citations and almost never in study text, per 1,000
// characters. Measured on the 167 eval chunks (3 Wikipedia PDFs): study text 0 to 2.1, reference
// lists 7 to 30, nothing in between. The threshold sits in that gap.

const MARKERS = [
  /\bdoi\b|\b10\.\d{4,9}\/\S+/gi, // doi:10.1038/... or a bare DOI
  /\b(ISBN|ISSN|PMID|PMC\d+|Bibcode|S2CID|arXiv|OCLC|JSTOR)\b/g, // catalogue numbers
  /\b(Retrieved|Archived from|Accessed)\b/g, // "Retrieved 2023-07-15"
  /https?:\/\/\S+|\bwww\.\S+/gi, // links
  /\bet al\./g,
  /\(\d{4}[a-z]?\)/g, // a year in brackets: "Smith J (2008)"
  /\bpp?\. ?\d+/g, // page numbers: "pp. 529"
];

export const REFERENCE_MARKERS_PER_1000_CHARS = 5;
// A short note quoting one or two sources ("Smith et al. (2019)") is still a note.
const MIN_MARKERS = 3;

export function referenceMarkers(text: string): number {
  return MARKERS.reduce((count, pattern) => count + (text.match(pattern)?.length ?? 0), 0);
}

export function isReferenceList(text: string): boolean {
  const markers = referenceMarkers(text);
  return markers >= MIN_MARKERS && (markers * 1000) / Math.max(text.length, 1) >= REFERENCE_MARKERS_PER_1000_CHARS;
}
