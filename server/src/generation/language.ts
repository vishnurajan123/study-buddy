// Which language the model should write topics, cards and questions in.
//
// The prompts used to say only "the same language as the excerpts", and models still drifted:
// Groq named an English PDF's topics in German (Phase 5), and in the Phase 6 checkpoint every topic
// of an English PDF came out Norwegian ("Glykolyse"), then a practice quiz followed the Norwegian
// topic names. A rule that names the language is harder to get wrong than one that asks the model
// to work it out. So when the excerpts are clearly English, the prompt says "English".
//
// How "clearly English" is decided: in English text, small words such as "the", "of", "and" and
// "is" are about a third of all words (measured on the 73 study chunks of the eval PDFs: 0.26 to
// 0.46). Other languages share few of these words, so their share stays far lower. The threshold
// sits well below English and well above the others.
//
// The limit: only English is named. Notes in any other language keep the general reminder, which
// is what they had before.

const ENGLISH_WORDS = new Set(
  ('the of and to in is a that for it as with was on are by this be from or which an at not have ' +
    'has were their its can also these but been into than other more most such when they one two used only').split(' '),
);
export const ENGLISH_SHARE = 0.15;
const MIN_WORDS = 30; // a few words say too little: "ATP synthase" is English and German
const SAMPLE_CHARS = 20_000; // plenty to decide; the prompts are about this size anyway

export const SAME_LANGUAGE_REMINDER = 'Write every name, summary, question and answer in the same language as the excerpts above.';
export const ENGLISH_REMINDER =
  'The excerpts above are in English. Write every name, summary, question and answer in English, even where a name or title above is in another language.';

// Share of the words that are common English words, or null when there are too few words to tell.
export function englishShare(text: string): number | null {
  const words = text.slice(0, SAMPLE_CHARS).toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < MIN_WORDS) return null;
  return words.filter((w) => ENGLISH_WORDS.has(w)).length / words.length;
}

// The last line of a topics, cards or quiz prompt: models follow a rule placed after the content
// more reliably than one in the instructions (Phase 4 found the same for answer style).
export function languageReminder(excerpts: string[]): string {
  const share = englishShare(excerpts.join(' '));
  return share !== null && share >= ENGLISH_SHARE ? ENGLISH_REMINDER : SAME_LANGUAGE_REMINDER;
}
