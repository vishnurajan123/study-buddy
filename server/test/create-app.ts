import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FakeModel, overrideModels, type FakeModelCall } from '@nestjs/ai/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.ts';
import { Clock } from '../src/common/clock.ts';
import { configureApp } from '../src/app.setup.ts';
import { REWRITE_INSTRUCTIONS } from '../src/rag/rewrite.ts';

// Every e2e test boots the app through this, so no test ever calls a real language model (that
// would spend the free-tier quota and give different answers each run).
//
// Every booted app also runs a queue worker, and the test files run in parallel: a job uploaded
// by one file may be processed by another file's app. So all of them answer with the same fake.
// (vitest.config.ts also gives tests their own queue prefix and a fake Gemini key.)
export async function createTestApp(): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const chat = new FakeModel(fakeChat);
  overrideModels(builder, { default: new FakeModel(fakeTopics), chat, generate: new FakeModel(fakeGenerate) });
  const clock = new TestClock();
  builder.overrideProvider(Clock).useValue(clock);
  const app = (await builder.compile()).createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  chatModels.set(app, chat);
  clocks.set(app, clock);
  return app;
}

// The app's clock runs with real time until a test moves it forward ("two simulated days").
export class TestClock extends Clock {
  private offsetMs = 0;
  override now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }
  travel(days: number): void {
    this.offsetMs += days * 24 * 60 * 60 * 1000;
  }
}
const clocks = new WeakMap<INestApplication<App>, TestClock>();
export function clockOf(app: INestApplication<App>): TestClock {
  return clocks.get(app)!;
}

// The fake `chat` model of an app: tests read `.calls` to see what the model was sent.
const chatModels = new WeakMap<INestApplication<App>, FakeModel>();
export function chatModelOf(app: INestApplication<App>): FakeModel {
  return chatModels.get(app)!;
}

// A document whose text contains this marker gets a model failure instead of topics.
export const FAIL_TOPICS_MARKER = 'FAIL-TOPICS';

// Answers the topics call like a model would: excerpts 1..n of the prompt split into two topics
// ("Topic one", "Topic two"), or one topic for a single excerpt.
function fakeTopics(call: FakeModelCall) {
  const prompt = call.lastUserMessage ?? '';
  if (prompt.includes(FAIL_TOPICS_MARKER)) return new Error('fake provider is down');
  const count = prompt.split('\n').filter((line) => /^\[\d+\] /.test(line)).length;
  const all = Array.from({ length: count }, (_, i) => i + 1);
  const half = Math.ceil(count / 2);
  const topics =
    count < 2
      ? [{ name: 'Topic one', summary: 'Everything.', excerpts: all }]
      : [
          { name: 'Topic one', summary: 'The first half.', excerpts: all.slice(0, half) },
          { name: 'Topic two', summary: 'The second half.', excerpts: all.slice(half) },
        ];
  return { object: { topics } };
}

// A question containing this marker gets a model failure instead of an answer.
export const FAIL_CHAT_MARKER = 'FAIL-CHAT';
// A follow-up containing this marker gets a failed rewrite (the answer itself still works).
export const FAIL_REWRITE_MARKER = 'FAIL-REWRITE';

// Answers a chat question like a model would, citing the page of the first excerpt it was given:
// "[Source 1] Plant biology, p.1" in the prompt -> "... [p.1]". In "explain like I'm new" mode it
// starts with "Simply put:", so tests can see the mode reached the model.
//
// Follow-up rewrites (FR-14) use the same model: those get "<question> (about: <first question>)".
function fakeChat(call: FakeModelCall) {
  const prompt = call.lastUserMessage ?? '';
  if (call.instructions === REWRITE_INSTRUCTIONS) {
    if (prompt.includes(FAIL_REWRITE_MARKER)) return new Error('fake provider is down');
    const question = /^QUESTION TO REWRITE: (.*)$/m.exec(prompt)?.[1];
    const first = /^Student: (.*)$/m.exec(prompt)?.[1];
    return { text: `${question} (about: ${first})` };
  }
  if (prompt.includes(FAIL_CHAT_MARKER)) return new Error('fake provider is down');
  const page = /^\[Source 1\] .*, p\.(\d+)/m.exec(prompt)?.[1] ?? '?';
  const simple = prompt.includes("Explain like I'm new") ? 'Simply put: ' : '';
  return { text: `${simple}Your notes explain it on this page [p.${page}].`, chunkDelay: 1 };
}

// Markers for the fake `generate` model (cards and quizzes), put in a document's text:
export const FAIL_GENERATE_MARKER = 'FAIL-GENERATE'; // every provider fails
export const MALFORMED_ONCE_MARKER = 'MALFORMED-ONCE'; // a wrong shape first, a good answer when asked again
export const MALFORMED_ALWAYS_MARKER = 'MALFORMED-ALWAYS'; // a wrong shape every time
export const BROKEN_JSON_MARKER = 'BROKEN-JSON'; // text that is not JSON at all, every time (a cut-off answer)

// Prompts already answered with a wrong shape. Per process: both tries of one job (or one quiz
// request) run in the same process, so this sees them both even though another test file's app
// may run a card job.
const malformedOnce = new Set<string>();

// Answers like a model making cards: for each excerpt one good card (on its first page, quoting the
// excerpt's first words), plus a card whose quote is not in the notes and a repeat of the first, so
// every run exercises the cleaning step.
// Quiz prompts (they start with "Quiz topics:") get fakeQuiz.
function fakeGenerate(call: FakeModelCall) {
  const prompt = call.lastUserMessage ?? '';
  if (prompt.includes(FAIL_GENERATE_MARKER)) return new Error('fake provider is down');
  const quiz = prompt.startsWith('Quiz topics:');
  const wrongShape = { object: quiz ? { questions: [{ question: 'not the schema' }] } : { cards: [{ question: 'not the schema' }] } };
  if (prompt.includes(MALFORMED_ALWAYS_MARKER)) return wrongShape;
  if (prompt.includes(BROKEN_JSON_MARKER)) return { text: quiz ? '{"questions": [{"type": "mcq", "prompt": "Cut o' : '{"cards": [{"front": "Cut o' };
  if (prompt.includes(MALFORMED_ONCE_MARKER) && !malformedOnce.has(prompt)) {
    malformedOnce.add(prompt);
    return wrongShape;
  }
  // Each excerpt's number, first page and first 8 words (the quote the server looks up).
  const excerpts = [...prompt.matchAll(/^\[Excerpt (\d+)\] \(pages? (\d+)[^\n]*\n([\s\S]*?)(?=\n\n\[Excerpt |\n\n## |(?![\s\S]))/gm)].map((m) => ({
    n: Number(m[1]),
    page: Number(m[2]),
    quote: m[3]!.trim().split(/\s+/).slice(0, 8).join(' '),
  }));
  if (quiz) return fakeQuiz(excerpts);
  const good = excerpts.map(({ n, page, quote }) => ({ front: `What does excerpt ${n} say?`, back: `What is on page ${page}.`, excerpt: n, page, quote }));
  return { object: { cards: [...good, { front: 'Not quoted?', back: 'No.', excerpt: 1, page: 999, quote: NOT_IN_NOTES_QUOTE }, good[0]!] } };
}

// Answers like a model making a quiz: per excerpt one good MCQ (right answer "Right <n>", given
// first) and one good true/false; then one of each way a question can be wrong. Only the good ones
// may reach the API (NFR-7).
const NOT_IN_NOTES_QUOTE = 'words that the notes never contain anywhere';

function fakeQuiz(excerpts: { n: number; page: number; quote: string }[]) {
  const base = { explanation: 'The notes say so.', difficulty: 'easy' as const };
  const good = excerpts.flatMap(({ n, page, quote }) => [
    { ...base, type: 'mcq' as const, prompt: `Which is right about excerpt ${n}?`, options: [`Right ${n}`, `Wrong ${n}a`, `Wrong ${n}b`, `Wrong ${n}c`], correctIndex: 0, excerpt: n, page, quote },
    { ...base, type: 'true_false' as const, prompt: `Excerpt ${n} is true.`, options: ['true', 'false'], correctIndex: 0, excerpt: n, page, quote },
  ]);
  const first = { excerpt: 1, page: excerpts[0]!.page, quote: excerpts[0]!.quote };
  const bad = [
    { ...base, type: 'mcq' as const, prompt: 'Three options?', options: ['A', 'B', 'C'], correctIndex: 0, ...first },
    { ...base, type: 'mcq' as const, prompt: 'Answer out of range?', options: ['A', 'B', 'C', 'D'], correctIndex: 7, ...first },
    { ...base, type: 'mcq' as const, prompt: 'Not quoted?', options: ['A', 'B', 'C', 'D'], correctIndex: 1, excerpt: 1, page: 999, quote: NOT_IN_NOTES_QUOTE },
    { ...base, type: 'true_false' as const, prompt: 'Yes or no?', options: ['Yes', 'No'], correctIndex: 0, ...first },
    { ...base, type: 'mcq' as const, prompt: 'No such excerpt?', options: ['A', 'B', 'C', 'D'], correctIndex: 0, excerpt: 99, page: 1, quote: 'whatever it is, excerpt 99 does not exist' },
    good[0]!, // a repeat
  ];
  return { object: { questions: [...good, ...bad] } };
}
