import {
  QUESTION_EXPLANATION_MAX_CHARS,
  QUESTION_OPTION_MAX_CHARS,
  QUESTION_PROMPT_MAX_CHARS,
  QUIZ_QUESTION_COUNT,
  type Difficulty,
  type QuestionType,
  type QuizGeneration,
} from 'core';
import { CARD_PROMPT_BUDGET_CHARS, pickExcerpts } from '../cards/generation.ts';
import { locate } from '../generation/locate-quote.ts';
import { languageReminder } from '../generation/language.ts';

// The pure parts of making a quiz (FR-17, SRS 8.3): which excerpts the model reads, the prompt, and
// checking every question it answers. No network, so all unit-tested. Same approach as the cards
// (cards/generation.ts); a question has more ways to be wrong, so more rules.

export type QuizTopic = { id: string; name: string; summary: string; documentTitle: string };
export type ExcerptForQuiz = { id: string; topicId: string; text: string; pageStart: number; pageEnd: number; pageBreaks: number[] };
export type CleanQuestion = {
  topicId: string;
  chunkId: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourcePage: number;
  difficulty: Difficulty;
};
export type QuestionDropReason =
  | 'no such excerpt'
  | 'quote not in excerpt'
  | 'page not in excerpt'
  | 'empty text'
  | 'too long'
  | 'bad options'
  | 'bad answer index'
  | 'duplicate'
  | 'over the limit';

// The same budget as cards (about 4,000 tokens for Groq's 8,000 a minute), shared fairly: each
// chosen topic gets an equal slice, so one big topic cannot crowd the others out of the quiz.
export const QUIZ_PROMPT_BUDGET_CHARS = CARD_PROMPT_BUDGET_CHARS;
export const QUESTIONS_PER_EXCERPT = 3;
export const QUESTIONS_MIN = 4;

// Returned topic by topic, in the order the prompt numbers them (quizPrompt, cleanQuestions rely on it).
export function pickQuizExcerpts(topics: QuizTopic[], excerpts: ExcerptForQuiz[], budget = QUIZ_PROMPT_BUDGET_CHARS): ExcerptForQuiz[] {
  const slice = Math.floor(budget / Math.max(1, topics.length));
  return topics.flatMap((t) => {
    const own = excerpts.filter((e) => e.topicId === t.id);
    return own.length ? pickExcerpts(own, slice) : [];
  });
}

// How many questions to ask for: 10, fewer for a small amount of text (3 per excerpt, at least 4),
// so a one-excerpt topic does not get ten versions of the same question.
export function questionCount(excerptCount: number): number {
  return Math.min(QUIZ_QUESTION_COUNT, Math.max(QUESTIONS_MIN, excerptCount * QUESTIONS_PER_EXCERPT));
}

// Phase 6, FR-21: a weak topic gets a practice quiz of 5 questions, one level easier, from the
// excerpts its earlier questions used least. A smaller budget than a full quiz: 5 questions need
// only a few excerpts.
export const PRACTICE_QUESTION_COUNT = 5;
export const PRACTICE_BUDGET_CHARS = 6_000;

const DIFFICULTY_MEANING: Record<Difficulty, string> = {
  easy: 'recall a fact the excerpt states directly',
  medium: 'explain or connect two facts',
  hard: 'apply or compare',
};

// One level easier; easy stays easy.
export function easier(difficulty: Difficulty): Difficulty {
  return difficulty === 'hard' ? 'medium' : 'easy';
}

// Excerpts that no question has used yet come first (FR-21: "unused chunks"), then the least used.
// Taken in that order while they fit the budget (always one), then put back in document order so
// the prompt reads like the notes.
export function pickPracticeExcerpts<T extends { text: string; position: number; useCount: number }>(
  excerpts: T[],
  budget = PRACTICE_BUDGET_CHARS,
): T[] {
  const byUse = [...excerpts].sort((a, b) => a.useCount - b.useCount || a.position - b.position);
  const picked: T[] = [];
  let used = 0;
  for (const e of byUse) {
    if (picked.length && used + e.text.length > budget) continue; // a shorter one may still fit
    picked.push(e);
    used += e.text.length;
  }
  return picked.sort((a, b) => a.position - b.position);
}

// `difficulty`: every question at that level (practice quizzes); left out, a mix (chosen quizzes).
export function quizInstructions(count: number, difficulty?: Difficulty): string {
  return [
    'You write quiz questions for a student revising their own notes.',
    `Write ${count} questions from the numbered excerpts, spread evenly over the topics; fewer only if the excerpts hold too little.`,
    'About two thirds are "mcq": a question with exactly 4 different options, one of them correct. The wrong options must be plausible to someone who has not studied, but clearly wrong according to the excerpt.',
    'Never use "all of the above", "none of the above" or "both" as an option.',
    // Both from the step 5 dry run: "29 to 30 ATP" with 29 and 30 both offered, and a "net" figure
    // the excerpt never gave, whose explanation then argued with itself.
    'Exactly one option is correct according to the excerpt. When the excerpt gives a range or an estimate, no wrong option may fall inside it.',
    // From the NFR-1 check: "J/K" offered next to the same unit in base units, two ranges the notes
    // both give, "enzymes" when the notes count "enzymes and co-enzymes".
    'No wrong option may be the right answer in other words, units or notation. If the excerpt gives two different figures or estimates for the same thing, do not ask for that figure.',
    'Ask only for what the excerpt states: no "net", "total" or "most" unless the excerpt gives that exact figure. If justifying the answer would need "however", the question is ambiguous: write a different one.',
    'The rest are "true_false": a statement to judge, options exactly ["True", "False"]. Make some of the statements false.',
    'Each question tests one fact, definition, cause, process step or relationship that matters, and makes sense on its own: never "according to the excerpt" or "in this text".',
    difficulty
      ? `Every question is "${difficulty}": ${DIFFICULTY_MEANING[difficulty]}. The student is struggling with this topic, so keep the questions clear and direct.`
      : 'Mix difficulties: easy = recall a fact, medium = explain or connect two facts, hard = apply or compare.',
    'The explanation says in 1 or 2 sentences why the right answer is right, using only what the excerpt says. No outside knowledge.',
    'Write the explanation to the student, who calls the excerpts "your notes": never "the excerpt" or "the text". State the fact, or say "Your notes say...".',
    'Skip reference lists, citations, author names of sources, URLs and figure captions.',
    "For each question give the number of the excerpt it comes from, the page where its answer is written, within that excerpt's pages, and a quote: 5 to 25 words copied exactly from the excerpt, the words that hold the answer.",
    'Write in the language of the excerpts.',
  ].join(' ');
}

// "Quiz topics:" first: the e2e fake model (test/create-app.ts) tells quiz calls from card calls by it.
export function quizPrompt(topics: QuizTopic[], excerpts: ExcerptForQuiz[]): string {
  let n = 0;
  const sections = topics
    .map((t, i) => {
      const blocks = excerpts.filter((e) => e.topicId === t.id).map((e) => `[Excerpt ${++n}] (${pageLabel(e)})\n${e.text.trim()}`);
      return blocks.length ? `## Topic ${i + 1}: "${t.name}" (from "${t.documentTitle}"): ${t.summary}\n\n${blocks.join('\n\n')}` : '';
    })
    .filter(Boolean);
  // The topic names come first and may be in another language than the notes: the reminder at the
  // end names the notes' language when it is English (generation/language.ts).
  return `Quiz topics: ${topics.map((t) => `"${t.name}"`).join(', ')}\n\n${sections.join('\n\n')}\n\n${languageReminder(excerpts.map((e) => e.text))}`;
}

function pageLabel(e: { pageStart: number; pageEnd: number }): string {
  return e.pageStart === e.pageEnd ? `page ${e.pageStart}` : `pages ${e.pageStart}-${e.pageEnd}`;
}

const ABOVE = /\b(all|none|both) of (the )?(above|these)\b/i;

// NFR-7: nothing the model makes reaches the student unchecked. Each question must name an excerpt
// that was in the prompt and quote it (its page comes from where the quote sits, locate-quote.ts); an MCQ needs 4 different, non-empty options; a
// true/false exactly True and False; the answer index must point at an option. Bad questions are
// dropped one by one (counted, for the log); the good ones are kept.
//
// `excerpts` as pickQuizExcerpts returned them (prompt order). `random` is for tests.
export function cleanQuestions(
  answer: QuizGeneration,
  excerpts: ExcerptForQuiz[],
  max: number,
  random: () => number = Math.random,
): { questions: CleanQuestion[]; dropped: Partial<Record<QuestionDropReason, number>>; corrected: number; unquoted: string[] } {
  const questions: CleanQuestion[] = [];
  const dropped: Partial<Record<QuestionDropReason, number>> = {};
  const seen = new Set<string>();
  const drop = (reason: QuestionDropReason) => (dropped[reason] = (dropped[reason] ?? 0) + 1);
  let corrected = 0; // pages the model got wrong
  const unquoted: string[] = [];

  for (const q of answer.questions) {
    const excerpt = Number.isInteger(q.excerpt) ? excerpts[q.excerpt - 1] : undefined; // numbered from 1
    if (!excerpt) { drop('no such excerpt'); continue; }
    const located = locate(excerpt, q.quote, q.page);
    if ('drop' in located) {
      drop(located.drop);
      if (located.drop === 'quote not in excerpt') unquoted.push(q.quote); // logged, to see why quotes miss
      continue;
    }
    const prompt = tidy(q.prompt);
    const explanation = tidy(q.explanation);
    if (!prompt || !explanation) { drop('empty text'); continue; }
    if (prompt.length > QUESTION_PROMPT_MAX_CHARS || explanation.length > QUESTION_EXPLANATION_MAX_CHARS) { drop('too long'); continue; }
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length) { drop('bad answer index'); continue; }

    const options = q.options.map(tidy);
    let fixed: { options: string[]; correctIndex: number } | null;
    if (q.type === 'mcq') fixed = mcqOptions(options, q.correctIndex, random);
    else fixed = trueFalseOptions(options, q.correctIndex);
    if (!fixed) { drop('bad options'); continue; }
    if (fixed.options.some((o) => o.length > QUESTION_OPTION_MAX_CHARS)) { drop('too long'); continue; }

    const key = prompt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (seen.has(key)) { drop('duplicate'); continue; }
    if (questions.length >= max) { drop('over the limit'); continue; }
    seen.add(key);
    if (located.page !== q.page) corrected++;
    questions.push({
      topicId: excerpt.topicId,
      chunkId: excerpt.id,
      type: q.type,
      prompt,
      ...fixed,
      explanation,
      sourcePage: located.page,
      difficulty: q.difficulty,
    });
  }
  return { questions, dropped, corrected, unquoted };
}

// 4 different, non-empty options, no "all of the above" (it would make no sense once shuffled).
// Then shuffled: models tend to put the right answer in the same place (usually first), and a
// student soon learns to pick that position without reading. Shuffling makes the position mean nothing.
function mcqOptions(options: string[], correctIndex: number, random: () => number): { options: string[]; correctIndex: number } | null {
  if (options.length !== 4 || options.some((o) => !o || ABOVE.test(o))) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return null;
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)); // Fisher-Yates: every order equally likely
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return { options: order.map((k) => options[k]!), correctIndex: order.indexOf(correctIndex) };
}

// Exactly True and False, in any case or order; stored as ["True", "False"] so the UI can rely on it.
function trueFalseOptions(options: string[], correctIndex: number): { options: string[]; correctIndex: number } | null {
  const lower = options.map((o) => o.toLowerCase());
  if (lower.length !== 2 || !lower.includes('true') || !lower.includes('false')) return null;
  return { options: ['True', 'False'], correctIndex: lower[correctIndex] === 'true' ? 0 : 1 };
}

// Page tags like [p.4] or 【p.4】 copied from chat habits are removed: the question shows its page itself.
const PAGE_TAG = /\s*[[【]\s*pp?\.\s*[\d\s,\-–]+[\]】]/g;
function tidy(text: string): string {
  return text.replace(PAGE_TAG, '').replace(/\s+/g, ' ').trim();
}
