import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FakeModel, overrideModels, type FakeModelCall } from '@nestjs/ai/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.ts';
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
  overrideModels(builder, { default: new FakeModel(fakeTopics), chat });
  const app = (await builder.compile()).createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  chatModels.set(app, chat);
  return app;
}

// The fake `chat` model of an app: tests read `.calls` to see what the model was sent.
const chatModels = new WeakMap<INestApplication<App>, FakeModel>();
export function chatModelOf(app: INestApplication<App>): FakeModel {
  return chatModels.get(app)!;
}

// A document whose text contains this marker gets a model failure instead of topics.
export const FAIL_TOPICS_MARKER = 'FAIL-TOPICS';

// Every topics call fails while this is on: "the provider is out of quota", then "back again".
let topicsDown = false;
export function setTopicsDown(down: boolean): void {
  topicsDown = down;
}

// Answers the topics call like a model would: excerpts 1..n of the prompt split into two topics
// ("Topic one", "Topic two"), or one topic for a single excerpt.
function fakeTopics(call: FakeModelCall) {
  const prompt = call.lastUserMessage ?? '';
  if (topicsDown || prompt.includes(FAIL_TOPICS_MARKER)) return new Error('fake provider is down');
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
