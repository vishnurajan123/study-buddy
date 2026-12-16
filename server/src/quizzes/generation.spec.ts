import type { QuizGeneration } from 'core';
import {
  cleanQuestions,
  easier,
  pickPracticeExcerpts,
  pickQuizExcerpts,
  questionCount,
  quizInstructions,
  quizPrompt,
  type ExcerptForQuiz,
  type QuizTopic,
} from './generation.ts';

const topic = (id: string): QuizTopic => ({ id, name: `Topic ${id}`, summary: `About ${id}.`, documentTitle: 'notes.pdf' });
const excerpt = (id: string, topicId: string, pageStart: number, pageEnd = pageStart, length = 100): ExcerptForQuiz => ({
  id,
  topicId,
  text: 'x'.repeat(length),
  pageStart,
  pageEnd,
  pageBreaks: [],
});
// The excerpt the cleaning tests use: pages 3-4, page 4 starting at "Pyruvate enters".
const TEXT = 'Glycolysis splits glucose into pyruvate in the cytosol.\n\nPyruvate enters the mitochondria for the Krebs cycle.';
const twoPages: ExcerptForQuiz = { id: 'c1', topicId: 't1', text: TEXT, pageStart: 3, pageEnd: 4, pageBreaks: [TEXT.indexOf('Pyruvate enters')] };
type Q = QuizGeneration['questions'][number];
const mcq = (over: Partial<Q> = {}): Q => ({
  type: 'mcq',
  prompt: 'What does glycolysis make?',
  options: ['Pyruvate', 'Glucose', 'Oxygen', 'Starch'],
  correctIndex: 0,
  explanation: 'Glycolysis splits glucose into pyruvate.',
  excerpt: 1,
  page: 3,
  quote: 'Glycolysis splits glucose into pyruvate',
  difficulty: 'easy',
  ...over,
});
const tf = (over: Partial<Q> = {}): Q => mcq({ type: 'true_false', prompt: 'Glycolysis needs oxygen.', options: ['True', 'False'], correctIndex: 1, ...over });
const clean = (questions: Q[], excerpts = [twoPages], max = 10, random = () => 0.5) =>
  cleanQuestions({ questions }, excerpts, max, random);

describe('pickQuizExcerpts', () => {
  it('gives every topic an equal share of the budget, so a big topic cannot crowd out a small one', () => {
    const big = Array.from({ length: 40 }, (_, i) => excerpt(`b${i}`, 'big', i + 1, i + 1, 1000));
    const small = [excerpt('s1', 'small', 50, 50, 1000), excerpt('s2', 'small', 51, 51, 1000)];
    const picked = pickQuizExcerpts([topic('big'), topic('small')], [...big, ...small], 12_000);
    expect(picked.filter((e) => e.topicId === 'small')).toHaveLength(2);
    expect(picked.filter((e) => e.topicId === 'big').length).toBeLessThanOrEqual(6);
    expect(picked.reduce((n, e) => n + e.text.length, 0)).toBeLessThanOrEqual(12_000);
  });

  it('returns the excerpts topic by topic, in the order of the chosen topics', () => {
    const picked = pickQuizExcerpts([topic('t2'), topic('t1')], [excerpt('a', 't1', 1), excerpt('b', 't2', 2), excerpt('c', 't1', 3)]);
    expect(picked.map((e) => e.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('questionCount', () => {
  it('asks 3 per excerpt, at least 4 and at most 10', () => {
    expect(questionCount(1)).toBe(4);
    expect(questionCount(2)).toBe(6);
    expect(questionCount(9)).toBe(10);
  });
});

describe('quizPrompt', () => {
  it('starts with the topic names and numbers the excerpts across topics', () => {
    const prompt = quizPrompt([topic('t1'), topic('t2')], [excerpt('a', 't1', 1), excerpt('b', 't2', 2, 3)]);
    expect(prompt.startsWith('Quiz topics: "Topic t1", "Topic t2"')).toBe(true);
    expect(prompt).toContain('[Excerpt 1] (page 1)');
    expect(prompt).toContain('[Excerpt 2] (pages 2-3)');
    expect(prompt.indexOf('## Topic 1')).toBeLessThan(prompt.indexOf('[Excerpt 1]'));
    expect(prompt.indexOf('## Topic 2')).toBeLessThan(prompt.indexOf('[Excerpt 2]'));
  });
});

describe('cleanQuestions (NFR-7)', () => {
  it('keeps a good MCQ, with its excerpt, page and topic, and the right answer still pointing at the right text', () => {
    const { questions, dropped } = clean([mcq()]);
    expect(dropped).toEqual({});
    expect(questions).toHaveLength(1);
    const q = questions[0]!;
    expect(q).toMatchObject({ topicId: 't1', chunkId: 'c1', sourcePage: 3, type: 'mcq' });
    expect(q.options[q.correctIndex]).toBe('Pyruvate');
    expect([...q.options].sort()).toEqual(['Glucose', 'Oxygen', 'Pyruvate', 'Starch']);
  });

  it('takes the page from where the quote sits, not from the model (NFR-1)', () => {
    const { questions, corrected } = clean([mcq({ page: 3, quote: 'enters the mitochondria for the Krebs cycle' }), tf({ page: 9 })]);
    expect(questions.map((q) => q.sourcePage)).toEqual([4, 3]);
    expect(corrected).toBe(2);
  });

  it('keeps the model page, if inside the excerpt, when the excerpt does not know its page breaks', () => {
    const old = { ...twoPages, pageBreaks: [] }; // made before migration 0008
    expect(clean([mcq({ page: 4 })], [old]).questions[0]!.sourcePage).toBe(4);
    expect(clean([mcq({ page: 9 })], [old]).dropped).toEqual({ 'page not in excerpt': 1 });
  });

  it('shuffles MCQ options, so the right answer is not always where the model put it', () => {
    const positions = new Set<number>();
    for (const r of [0, 0.3, 0.6, 0.99]) positions.add(clean([mcq()], undefined, 10, () => r).questions[0]!.correctIndex);
    expect(positions.size).toBeGreaterThan(1);
  });

  it('stores true/false as ["True", "False"] whatever the case or order the model used', () => {
    const { questions } = clean([tf({ options: ['false', 'TRUE'], correctIndex: 1 }), tf({ prompt: 'Other.', options: ['False', 'True'], correctIndex: 0 })]);
    expect(questions.map((q) => [q.options, q.correctIndex])).toEqual([
      [['True', 'False'], 0],
      [['True', 'False'], 1],
    ]);
  });

  it.each<[string, Q, string]>([
    ['an excerpt that was not in the prompt', mcq({ excerpt: 2 }), 'no such excerpt'],
    ['a quote that is not in the excerpt', mcq({ quote: 'oxygen is the final electron acceptor' }), 'quote not in excerpt'],
    ['a quote too short to place', mcq({ quote: 'glucose' }), 'quote not in excerpt'],
    ['an empty question', mcq({ prompt: '  ' }), 'empty text'],
    ['an empty explanation', mcq({ explanation: '' }), 'empty text'],
    ['an over-long question', mcq({ prompt: 'x'.repeat(501) }), 'too long'],
    ['an over-long option', mcq({ options: ['a', 'b', 'c', 'x'.repeat(201)] }), 'too long'],
    ['an MCQ with 3 options', mcq({ options: ['a', 'b', 'c'] }), 'bad options'],
    ['an MCQ with a repeated option', mcq({ options: ['a', 'A', 'b', 'c'] }), 'bad options'],
    ['an MCQ with an empty option', mcq({ options: ['a', ' ', 'b', 'c'] }), 'bad options'],
    ['"all of the above"', mcq({ options: ['a', 'b', 'c', 'All of the above'] }), 'bad options'],
    ['a true/false with other options', tf({ options: ['Yes', 'No'] }), 'bad options'],
    ['an answer index out of range', mcq({ correctIndex: 4 }), 'bad answer index'],
    ['a negative answer index', mcq({ correctIndex: -1 }), 'bad answer index'],
  ])('drops %s', (_, question, reason) => {
    const { questions, dropped } = clean([question]);
    expect(questions).toEqual([]);
    expect(dropped).toEqual({ [reason]: 1 });
  });

  it('drops repeats and anything over the limit, and removes page tags', () => {
    const { questions, dropped } = clean([mcq({ prompt: 'What does glycolysis make? [p.3]' }), mcq({ prompt: 'what does glycolysis MAKE?' }), tf(), tf({ prompt: 'Third.' })], undefined, 2);
    expect(questions.map((q) => q.prompt)).toEqual(['What does glycolysis make?', 'Glycolysis needs oxygen.']);
    expect(dropped).toEqual({ duplicate: 1, 'over the limit': 1 });
  });
});

describe('practice quizzes (FR-21)', () => {
  it('goes one difficulty level easier, easy staying easy', () => {
    expect([easier('hard'), easier('medium'), easier('easy')]).toEqual(['medium', 'easy', 'easy']);
  });

  it('asks for one difficulty when given, a mix otherwise', () => {
    expect(quizInstructions(5, 'easy')).toContain('Every question is "easy": recall a fact the excerpt states directly.');
    expect(quizInstructions(5, 'easy')).not.toContain('Mix difficulties');
    expect(quizInstructions(10)).toContain('Mix difficulties');
  });

  it('takes the unused excerpts first, then the least used, within the budget, in document order', () => {
    const e = (position: number, useCount: number, length = 1000) => ({ text: 'x'.repeat(length), position, useCount });
    const all = [e(0, 3), e(1, 0), e(2, 1), e(3, 0), e(4, 2)];
    expect(pickPracticeExcerpts(all, 2_500).map((x) => x.position)).toEqual([1, 3]); // the two unused
    expect(pickPracticeExcerpts(all, 3_000).map((x) => x.position)).toEqual([1, 2, 3]); // + the least used
    expect(pickPracticeExcerpts([e(0, 0, 9_000)], 2_500)).toHaveLength(1); // always one
    // A big unused excerpt that does not fit is skipped for a smaller one that does.
    expect(pickPracticeExcerpts([e(0, 0, 2_000), e(1, 0, 2_000), e(2, 1, 400)], 2_500).map((x) => x.position)).toEqual([0, 2]);
  });
});
