import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FakeModel, overrideModels, type FakeModelCall } from '@nestjs/ai/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.ts';
import { configureApp } from '../src/app.setup.ts';

// Every e2e test boots the app through this, so no test ever calls a real language model (that
// would spend the free-tier quota and give different answers each run).
//
// Every booted app also runs a queue worker, and the test files run in parallel: a job uploaded
// by one file may be processed by another file's app. So all of them answer with the same fake.
// (vitest.config.ts also gives tests their own queue prefix and a fake Gemini key.)
export async function createTestApp(): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  overrideModels(builder, { default: new FakeModel(fakeTopics) });
  const app = (await builder.compile()).createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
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
