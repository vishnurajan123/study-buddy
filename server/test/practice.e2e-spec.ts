import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import type { Queue } from 'bullmq';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, cardSchema, documentDetailSchema, documentSchema, quizListSchema, quizSchema, type QuizDto, type TopicDto } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { chunks, documents, questions, users } from '../src/db/schema.ts';
import { PRACTICE_QUEUE, type PracticeJob } from '../src/quizzes/practice.queue.ts';
import { PracticeService } from '../src/quizzes/practice.service.ts';
import { clockOf, createTestApp } from './create-app.ts';
import { makePdf } from './fixtures/make-pdf.ts';

// FR-21: a topic left weak by wrong answers gets a practice quiz of up to 5 questions from the
// "practice" queue's worker (with the fake `generate` model). Any test file's app may run the job,
// so the queue path is tested with real time; the "a day later" case calls PracticeService.make in
// this app, whose clock is moved.
describe('Practice quizzes (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let queue: Queue<PracticeJob>;
  const email = `e2e-${randomUUID()}@example.com`;
  let token = '';
  const api = () => ({
    get: (url: string) => request(app.getHttpServer()).get(`/api${url}`).set('Authorization', `Bearer ${token}`),
    post: (url: string, body?: object) => request(app.getHttpServer()).post(`/api${url}`).set('Authorization', `Bearer ${token}`).send(body),
  });

  const topicFrom = async (text: string): Promise<TopicDto> => {
    const pdf = makePdf([[`${text} Page one has enough words to count as text.`], [`More about it on page two. ${text}`]]);
    const res = await request(app.getHttpServer()).post('/api/documents').set('Authorization', `Bearer ${token}`).attach('file', pdf, 'notes.pdf').expect(201);
    const { id } = documentSchema.parse(res.body);
    for (let i = 0; i < 100; i++) {
      const doc = documentDetailSchema.parse((await api().get(`/documents/${id}`)).body);
      if (doc.status !== 'processing') return doc.topics[0]!;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('document still processing');
  };

  // Forgets n new cards of the topic (grade 1): each pulls the topic's mastery down.
  const forget = async (topicId: string, n: number): Promise<void> => {
    for (let i = 0; i < n; i++) {
      const card = cardSchema.parse((await api().post('/cards', { topicId, front: `Q${randomUUID()}?`, back: 'A.' }).expect(201)).body);
      await api().post(`/review/${card.id}`, { grade: 1 }).expect(201);
    }
  };

  // Waits until the topic's practice job has finished, and returns what it decided.
  const jobOutcome = async (topicId: string): Promise<string> => {
    for (let i = 0; i < 150; i++) {
      const job = await queue.getJob(topicId);
      if (job && (await job.isCompleted())) return job.returnvalue as string;
      if (job && (await job.isFailed())) throw new Error(`practice job failed: ${job.failedReason}`);
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('practice job did not finish');
  };

  const practiceQuizzes = async (): Promise<QuizDto[]> => {
    const list = quizListSchema.parse((await api().get('/quizzes').expect(200)).body).filter((q) => q.kind === 'practice');
    return Promise.all(list.map(async (q) => quizSchema.parse((await api().get(`/quizzes/${q.id}`).expect(200)).body)));
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    queue = app.get<Queue<PracticeJob>>(getQueueToken(PRACTICE_QUEUE));
    const res = await request(app.getHttpServer()).post('/api/auth/register').send({ email, password: 'correct horse battery' }).expect(201);
    token = authResponseSchema.parse(res.body).accessToken;
  });

  // The practice worker takes one job at a time, and other test files queue theirs too.
  const SLOW = 30_000;

  afterAll(async () => {
    const rows = await db.select({ key: documents.filePath }).from(documents).innerJoin(users, eq(users.id, documents.userId)).where(eq(users.email, email));
    if (rows.length) await app.get(StorageDisk).delete(rows.map((r) => r.key));
    await db.delete(users).where(eq(users.email, email));
    await app.close();
  });

  it('makes a practice quiz once a topic is weak, from its own excerpts, at most 5 questions (FR-21)', async () => {
    const topic = await topicFrom('Mitochondria make most of the cell\'s ATP by oxidative phosphorylation.');
    await forget(topic.id, 2); // 0.5 -> 0.35 -> 0.245: low, but only 2 answers: not weak yet
    expect(await queue.getJob(topic.id)).toBeUndefined();

    await forget(topic.id, 1); // the 3rd answer: weak
    expect(await jobOutcome(topic.id)).toBe('made');
    const [practice, ...more] = await practiceQuizzes();
    expect(more).toEqual([]);
    expect(practice!.kind).toBe('practice');
    expect(practice!.questions.length).toBeGreaterThan(0);
    expect(practice!.questions.length).toBeLessThanOrEqual(5);
    expect(practice!.questions.every((q) => q.topicId === topic.id && q.answer === null)).toBe(true);
    // Every question comes from this topic's excerpts.
    const own = (await db.select({ id: chunks.id }).from(chunks).where(eq(chunks.topicId, topic.id))).map((c) => c.id);
    const used = await db.select({ chunkId: questions.chunkId }).from(questions).where(eq(questions.quizId, practice!.id));
    expect(used.every((q) => own.includes(q.chunkId!))).toBe(true);

    // Still weak, but a practice quiz is waiting: no second one.
    await forget(topic.id, 1);
    expect(await jobOutcome(topic.id)).toBe('one waiting');
    expect(await practiceQuizzes()).toHaveLength(1);

    // Taken (all wrong), still weak: none within 24 hours...
    for (const q of practice!.questions) {
      await api().post(`/quizzes/${practice!.id}/answers`, { questionId: q.id, chosenIndex: q.options.length - 1 }).expect(201);
    }
    // Those wrong answers queued a job too: let it finish first. Calling make() below while the job
    // runs would be two checks at once, both seeing no quiz waiting. In the app only the queue
    // calls make(), and BullMQ never runs two jobs with the same id (the topic id) at once.
    // (A job that ran while the answers were still coming in says 'one waiting'.)
    expect(['made recently', 'one waiting']).toContain(await jobOutcome(topic.id));
    const practiceService = app.get(PracticeService);
    expect(await practiceService.make(topic.id)).toBe('made recently');
    // ...and a new one a day later.
    clockOf(app).travel(1);
    expect(await practiceService.make(topic.id)).toBe('made');
    expect(await practiceQuizzes()).toHaveLength(2);
  }, SLOW);

  it('makes nothing for a topic that is not weak, or one with no text of its own', async () => {
    const service = app.get(PracticeService);
    const strong = await topicFrom('Photosynthesis turns light energy into chemical energy in chloroplasts.');
    expect(await service.make(strong.id)).toBe('not weak');
    expect(await service.make(randomUUID())).toBe('gone');

    // A weak topic whose excerpts were all deleted: nothing to ask about.
    const empty = await topicFrom('Osmosis moves water across a membrane toward more dissolved salt.');
    await forget(empty.id, 3);
    await jobOutcome(empty.id); // let the queued job finish first
    await db.delete(chunks).where(inArray(chunks.topicId, [empty.id]));
    await db.delete(questions).where(eq(questions.topicId, empty.id)); // and any practice quiz it made
    expect(await service.make(empty.id)).toBe('no text');
  }, SLOW);
});
