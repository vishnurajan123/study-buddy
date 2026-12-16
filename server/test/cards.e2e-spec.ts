import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, cardListSchema, cardSchema, documentDetailSchema, documentSchema, topicDetailSchema, type TopicDetailDto } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { chunks, documents, topics, users } from '../src/db/schema.ts';
import { BROKEN_JSON_MARKER, FAIL_GENERATE_MARKER, MALFORMED_ALWAYS_MARKER, MALFORMED_ONCE_MARKER, createTestApp } from './create-app.ts';
import { makePdf } from './fixtures/make-pdf.ts';

// Flashcards (FR-15, FR-16): asking for a topic's cards, the queue worker making them with the fake
// `generate` model (create-app.ts), checking every card (NFR-7), and the cards API.
describe('Cards (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const emails = [`e2e-${randomUUID()}@example.com`, `e2e-${randomUUID()}@example.com`];
  const tokens: string[] = [];
  const api = (token = tokens[0]!) => ({
    get: (url: string) => request(app.getHttpServer()).get(`/api${url}`).set('Authorization', `Bearer ${token}`),
    post: (url: string, body?: object) => request(app.getHttpServer()).post(`/api${url}`).set('Authorization', `Bearer ${token}`).send(body),
    patch: (url: string, body: object) => request(app.getHttpServer()).patch(`/api${url}`).set('Authorization', `Bearer ${token}`).send(body),
    delete: (url: string) => request(app.getHttpServer()).delete(`/api${url}`).set('Authorization', `Bearer ${token}`),
  });

  // A processed document with one topic (the fake topics model), its text on 2 pages.
  const topicFrom = async (text: string): Promise<TopicDetailDto> => {
    const pdf = makePdf([[`${text} Page one has enough words to count as text.`], [`More about it on page two. ${text}`]]);
    const res = await request(app.getHttpServer()).post('/api/documents').set('Authorization', `Bearer ${tokens[0]}`).attach('file', pdf, 'notes.pdf').expect(201);
    const { id } = documentSchema.parse(res.body);
    for (let i = 0; i < 100; i++) {
      const doc = documentDetailSchema.parse((await api().get(`/documents/${id}`)).body);
      if (doc.status !== 'processing') return topicDetailSchema.parse((await api().get(`/topics/${doc.topics[0]!.id}`).expect(200)).body);
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('document still processing');
  };

  // Polls the topic like the UI will, until its card job has finished.
  const waitForCards = async (topicId: string): Promise<TopicDetailDto> => {
    for (let i = 0; i < 100; i++) {
      const topic = topicDetailSchema.parse((await api().get(`/topics/${topicId}`).expect(200)).body);
      if (topic.cardsStatus !== 'generating') return topic;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('cards still generating');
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

  it('makes a topic\'s cards in the background; every card names its excerpt and a page inside it (FR-15)', async () => {
    const topic = await topicFrom('Glycolysis splits glucose into two pyruvate molecules in the cytosol.');
    expect(topic).toMatchObject({ cardsStatus: 'none', cardCount: 0, documentTitle: 'notes.pdf' });

    const res = await api().post(`/topics/${topic.id}/cards/generate`).expect(202);
    expect(res.body).toEqual({ cardsStatus: 'generating' });
    const done = await waitForCards(topic.id);
    expect(done.cardsStatus).toBe('ready');

    const list = cardListSchema.parse((await api().get(`/cards?topicId=${topic.id}`).expect(200)).body);
    const excerpts = await db.select().from(chunks).where(eq(chunks.topicId, topic.id));
    // The fake answered one good card per excerpt, one quoting words not in the notes (cited as page 999) and a repeat: only the good ones are kept.
    expect(list).toHaveLength(excerpts.length);
    expect(done.cardCount).toBe(list.length);
    for (const card of list) {
      const excerpt = excerpts.find((e) => e.id === card.chunkId)!;
      expect(excerpt).toBeDefined();
      expect(card.sourcePage).toBeGreaterThanOrEqual(excerpt.pageStart);
      expect(card.sourcePage).toBeLessThanOrEqual(excerpt.pageEnd);
      expect(card).toMatchObject({ createdBy: 'ai', reported: false });
    }
    expect(list.some((c) => c.sourcePage === 999)).toBe(false);

    // The documents page shows the same.
    const doc = documentDetailSchema.parse((await api().get(`/documents/${done.documentId}`)).body);
    expect(doc.topics[0]).toMatchObject({ cardsStatus: 'ready', cardCount: list.length });

    // A second set would repeat the first.
    const again = await api().post(`/topics/${topic.id}/cards/generate`).expect(409);
    expect(again.body.message).toBe('This topic already has cards.');
  });

  it('refuses a second request while cards are being made', async () => {
    const topic = await topicFrom('Osmosis moves water across a membrane.');
    await db.update(topics).set({ cardsStatus: 'generating' }).where(eq(topics.id, topic.id)); // as if a job were running
    const res = await api().post(`/topics/${topic.id}/cards/generate`).expect(409);
    expect(res.body.message).toBe('Cards for this topic are already being made.');
  });

  it('marks the topic failed when every model fails, and lets the student ask again', async () => {
    const topic = await topicFrom(`Notes about diffusion. ${FAIL_GENERATE_MARKER}`);
    await api().post(`/topics/${topic.id}/cards/generate`).expect(202);
    expect(await waitForCards(topic.id)).toMatchObject({ cardsStatus: 'failed', cardCount: 0 });
    await api().post(`/topics/${topic.id}/cards/generate`).expect(202); // failed is not final
    expect((await waitForCards(topic.id)).cardsStatus).toBe('failed');
  });

  it('asks once more when the answer has the wrong shape, and never saves a malformed answer (NFR-7)', async () => {
    const once = await topicFrom(`Notes about enzymes. ${MALFORMED_ONCE_MARKER}`);
    const always = await topicFrom(`Notes about proteins. ${MALFORMED_ALWAYS_MARKER}`);
    const broken = await topicFrom(`Notes about lipids. ${BROKEN_JSON_MARKER}`);
    await api().post(`/topics/${once.id}/cards/generate`).expect(202);
    await api().post(`/topics/${always.id}/cards/generate`).expect(202);
    await api().post(`/topics/${broken.id}/cards/generate`).expect(202);
    // Wrong first, right the second time: the retry saved the job.
    expect((await waitForCards(once.id)).cardsStatus).toBe('ready');
    // Wrong both times: failed, and nothing saved.
    expect(await waitForCards(always.id)).toMatchObject({ cardsStatus: 'failed', cardCount: 0 });
    // Not JSON at all (an answer cut off mid-way): the same, failed with nothing saved.
    expect(await waitForCards(broken.id)).toMatchObject({ cardsStatus: 'failed', cardCount: 0 });
  });

  it('lets the student add, edit, report and delete cards (FR-16)', async () => {
    const topic = await topicFrom('Mitochondria make most of the cell\'s ATP.');
    const created = cardSchema.parse(
      (await api().post('/cards', { topicId: topic.id, front: '  Where is most ATP made? ', back: 'In the mitochondria.' }).expect(201)).body,
    );
    expect(created).toMatchObject({ front: 'Where is most ATP made?', createdBy: 'user', chunkId: null, sourcePage: null, reported: false });
    await api().post('/cards', { topicId: topic.id, front: '', back: 'x' }).expect(400);

    const reported = cardSchema.parse((await api().post(`/cards/${created.id}/report`).expect(200)).body);
    expect(reported.reported).toBe(true);
    // Editing is how a wrong card gets fixed: the report is cleared.
    const edited = cardSchema.parse((await api().patch(`/cards/${created.id}`, { back: 'In the mitochondria, by oxidative phosphorylation.' }).expect(200)).body);
    expect(edited).toMatchObject({ front: 'Where is most ATP made?', back: 'In the mitochondria, by oxidative phosphorylation.', reported: false });
    await api().patch(`/cards/${created.id}`, {}).expect(400);

    // The student's own card does not count as "already has cards".
    await api().post(`/topics/${topic.id}/cards/generate`).expect(202);
    await waitForCards(topic.id);

    await api().delete(`/cards/${created.id}`).expect(204);
    await api().delete(`/cards/${created.id}`).expect(404);
    const list = cardListSchema.parse((await api().get(`/cards?topicId=${topic.id}`)).body);
    expect(list.every((c) => c.createdBy === 'ai')).toBe(true);
  });

  it("another user's topic and cards are 404, exactly like ones that do not exist (NFR-9)", async () => {
    const topic = await topicFrom('Photosynthesis makes glucose from carbon dioxide and water.');
    const card = cardSchema.parse((await api().post('/cards', { topicId: topic.id, front: 'Q?', back: 'A.' }).expect(201)).body);
    const other = api(tokens[1]);
    await other.get(`/topics/${topic.id}`).expect(404);
    await other.get(`/cards?topicId=${topic.id}`).expect(404);
    await other.post(`/topics/${topic.id}/cards/generate`).expect(404);
    await other.post('/cards', { topicId: topic.id, front: 'Q?', back: 'A.' }).expect(404);
    await other.patch(`/cards/${card.id}`, { back: 'Changed' }).expect(404);
    await other.post(`/cards/${card.id}/report`).expect(404);
    await other.delete(`/cards/${card.id}`).expect(404);
    await api().get(`/cards?topicId=not-a-uuid`).expect(400);
    // Nothing changed.
    const [mine] = cardListSchema.parse((await api().get(`/cards?topicId=${topic.id}`)).body);
    expect(mine).toMatchObject({ back: 'A.', reported: false });
  });
});
