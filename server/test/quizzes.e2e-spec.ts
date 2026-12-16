import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { answerResultSchema, authResponseSchema, documentDetailSchema, documentSchema, quizListSchema, quizSchema, type TopicDto } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { chunks, documents, questions, quizzes, users, topics as topicsTable } from '../src/db/schema.ts';
import { BROKEN_JSON_MARKER, FAIL_GENERATE_MARKER, MALFORMED_ALWAYS_MARKER, MALFORMED_ONCE_MARKER, createTestApp } from './create-app.ts';
import { makePdf } from './fixtures/make-pdf.ts';

// Quizzes (FR-17, FR-18): made in the request with the fake `generate` model (create-app.ts), every
// question checked (NFR-7), answers hidden until answered, graded one at a time, other users 404.
describe('Quizzes (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const emails = [`e2e-${randomUUID()}@example.com`, `e2e-${randomUUID()}@example.com`];
  const tokens: string[] = [];
  const api = (token = tokens[0]!) => ({
    get: (url: string) => request(app.getHttpServer()).get(`/api${url}`).set('Authorization', `Bearer ${token}`),
    post: (url: string, body?: object) => request(app.getHttpServer()).post(`/api${url}`).set('Authorization', `Bearer ${token}`).send(body),
  });

  // A processed document's topics (the fake topics model: one topic, or two for 2+ excerpts).
  const topicsFrom = async (text: string): Promise<{ documentId: string; topics: TopicDto[] }> => {
    const pdf = makePdf([[`${text} Page one has enough words to count as text.`], [`More about it on page two. ${text}`]]);
    const res = await request(app.getHttpServer()).post('/api/documents').set('Authorization', `Bearer ${tokens[0]}`).attach('file', pdf, 'notes.pdf').expect(201);
    const { id } = documentSchema.parse(res.body);
    for (let i = 0; i < 100; i++) {
      const doc = documentDetailSchema.parse((await api().get(`/documents/${id}`)).body);
      if (doc.status !== 'processing') return { documentId: id, topics: doc.topics };
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('document still processing');
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    for (const email of emails) {
      const res = await request(app.getHttpServer()).post('/api/auth/register').send({ email, password: 'correct horse battery' }).expect(201);
      tokens.push(authResponseSchema.parse(res.body).accessToken);
    }
  });

  afterAll(async () => {
    const rows = await db
      .select({ key: documents.filePath })
      .from(documents)
      .innerJoin(users, eq(users.id, documents.userId))
      .where(inArray(users.email, emails));
    if (rows.length) await app.get(StorageDisk).delete(rows.map((r) => r.key));
    await db.delete(users).where(inArray(users.email, emails)); // cascades to everything else
    await app.close();
  });

  it('makes a quiz from the chosen topics; only checked questions, and no answers before answering (FR-17, NFR-7)', async () => {
    const { topics } = await topicsFrom('The Krebs cycle runs in the mitochondrial matrix and releases carbon dioxide.');
    const topicIds = topics.map((t) => t.id);
    const res = await api().post('/quizzes', { topicIds }).expect(201);

    // The browser must not be able to read the answers in the network tab.
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('correctIndex');
    expect(raw).not.toContain('explanation');
    expect(raw).not.toContain('The notes say so');

    const quiz = quizSchema.parse(res.body);
    const excerpts = await db.select().from(chunks).where(inArray(chunks.topicId, topicIds));
    // The fake answered 2 good questions per excerpt plus 6 bad ones: only the good ones are kept.
    expect(quiz.questions).toHaveLength(excerpts.length * 2);
    expect(quiz.questions.map((q) => q.position)).toEqual(quiz.questions.map((_, i) => i));
    expect(quiz.topics.map((t) => t.id).sort()).toEqual([...topicIds].sort());
    expect(quiz.topics[0]).toMatchObject({ documentTitle: 'notes.pdf' });
    for (const q of quiz.questions) {
      expect(q.answer).toBeNull();
      expect(topicIds).toContain(q.topicId);
      if (q.type === 'mcq') expect(q.options).toHaveLength(4);
      else expect(q.options).toEqual(['True', 'False']);
    }
    const stored = await db.select().from(questions).where(eq(questions.quizId, quiz.id));
    for (const q of stored) {
      const excerpt = excerpts.find((e) => e.id === q.chunkId)!;
      expect(q.sourcePage).toBeGreaterThanOrEqual(excerpt.pageStart);
      expect(q.sourcePage).toBeLessThanOrEqual(excerpt.pageEnd);
      // The fake's right MCQ answer is "Right <n>": shuffling must keep the index on it.
      if (q.type === 'mcq') expect(q.options[q.correctIndex]).toMatch(/^Right \d+$/);
    }
  });

  it('grades each answer once and only then reveals the right option, the explanation and the page (FR-18)', async () => {
    const { topics } = await topicsFrom('Osmosis moves water across a membrane toward more dissolved salt.');
    const quiz = quizSchema.parse((await api().post('/quizzes', { topicIds: [topics[0]!.id] }).expect(201)).body);
    const stored = await db.select().from(questions).where(eq(questions.quizId, quiz.id));
    const [first, second] = quiz.questions;
    const right = stored.find((q) => q.id === first!.id)!;

    const graded = answerResultSchema.parse(
      (await api().post(`/quizzes/${quiz.id}/answers`, { questionId: first!.id, chosenIndex: right.correctIndex }).expect(201)).body,
    );
    expect(graded).toEqual({
      chosenIndex: right.correctIndex,
      isCorrect: true,
      correctIndex: right.correctIndex,
      explanation: right.explanation,
      sourcePage: right.sourcePage,
      chunkId: right.chunkId,
    });

    const wrongIndex = (stored.find((q) => q.id === second!.id)!.correctIndex + 1) % second!.options.length;
    const wrong = answerResultSchema.parse((await api().post(`/quizzes/${quiz.id}/answers`, { questionId: second!.id, chosenIndex: wrongIndex }).expect(201)).body);
    expect(wrong.isCorrect).toBe(false);

    // Once only, and only options that exist.
    const again = await api().post(`/quizzes/${quiz.id}/answers`, { questionId: first!.id, chosenIndex: 0 }).expect(409);
    expect(again.body.message).toBe('This question has already been answered.');
    await api().post(`/quizzes/${quiz.id}/answers`, { questionId: first!.id, chosenIndex: 4 }).expect(400);
    await api().post(`/quizzes/${quiz.id}/answers`, { questionId: first!.id, chosenIndex: -1 }).expect(400);

    // Reloading the quiz shows the answered questions with their result; the others still hide it.
    const reloaded = quizSchema.parse((await api().get(`/quizzes/${quiz.id}`).expect(200)).body);
    expect(reloaded.questions[0]!.answer).toEqual(graded);
    expect(reloaded.questions[1]!.answer).toMatchObject({ isCorrect: false });
    expect(reloaded.questions.slice(2).every((q) => q.answer === null)).toBe(true);

    // The list counts from the answers.
    const list = quizListSchema.parse((await api().get('/quizzes').expect(200)).body);
    expect(list.find((q) => q.id === quiz.id)).toMatchObject({
      questionCount: quiz.questions.length,
      answeredCount: 2,
      correctCount: 1,
      topicNames: [topics[0]!.name],
    });

    // Phase 6: each answer moved the topic's mastery (FR-20): right 0.5 -> 0.65, wrong -> 0.455.
    // The refused second answer did not count.
    const [topic] = await db.select().from(topicsTable).where(eq(topicsTable.id, topics[0]!.id));
    expect(topic).toMatchObject({ mastery: 0.455, answerCount: 2 });
  });

  it('asks again once after a wrong shape; a wrong shape twice, broken JSON or a failed model is 503 with nothing saved (NFR-7)', async () => {
    // Counted for this test's user only: other test files add and delete questions in parallel.
    const mine = () => db.$count(questions, inArray(questions.quizId, db.select({ id: quizzes.id }).from(quizzes).innerJoin(users, eq(users.id, quizzes.userId)).where(eq(users.email, emails[0]!))));
    const before = await mine();
    const once = await topicsFrom(`Diffusion spreads particles evenly. ${MALFORMED_ONCE_MARKER}`);
    await api().post('/quizzes', { topicIds: [once.topics[0]!.id] }).expect(201);

    for (const marker of [MALFORMED_ALWAYS_MARKER, BROKEN_JSON_MARKER, FAIL_GENERATE_MARKER]) {
      const { topics } = await topicsFrom(`Active transport uses ATP. ${marker}`);
      const quizzesBefore = quizListSchema.parse((await api().get('/quizzes')).body).length;
      const res = await api().post('/quizzes', { topicIds: [topics[0]!.id] }).expect(503);
      expect(res.body.message).toBe('Could not make a quiz right now. Try again in a minute.');
      expect(quizListSchema.parse((await api().get('/quizzes')).body)).toHaveLength(quizzesBefore);
    }
    expect(await mine()).toBeGreaterThan(before); // only the MALFORMED-ONCE quiz
  });

  it('refuses bad requests and other users\' topics and quizzes (NFR-9)', async () => {
    const { topics } = await topicsFrom('Mitosis makes two identical cells.');
    const id = topics[0]!.id;
    await api().post('/quizzes', { topicIds: [] }).expect(400);
    await api().post('/quizzes', { topicIds: [id, id] }).expect(400);
    await api().post('/quizzes', { topicIds: Array.from({ length: 6 }, () => randomUUID()) }).expect(400);

    const quiz = quizSchema.parse((await api().post('/quizzes', { topicIds: [id] }).expect(201)).body);
    const other = api(tokens[1]);
    await other.post('/quizzes', { topicIds: [id] }).expect(404);
    await other.get(`/quizzes/${quiz.id}`).expect(404);
    await other.post(`/quizzes/${quiz.id}/answers`, { questionId: quiz.questions[0]!.id, chosenIndex: 0 }).expect(404);
    expect((await other.get('/quizzes').expect(200)).body).toEqual([]);
    await api().get(`/quizzes/${randomUUID()}`).expect(404);
    await api().get('/quizzes/not-a-uuid').expect(400);
    // The other user's attempt did not answer it.
    expect(quizSchema.parse((await api().get(`/quizzes/${quiz.id}`)).body).questions[0]!.answer).toBeNull();
  });
});
