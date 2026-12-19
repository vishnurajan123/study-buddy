import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { asc, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, documentDetailSchema, documentListSchema, documentSchema, type DocumentDetailDto } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { FAIL_TOPICS_MARKER, createTestApp } from './create-app.ts';
import { answers, cards, chunks, documents, questions, quizzes, topics, users } from '../src/db/schema.ts';
import { IngestionRecovery } from '../src/ingestion/ingestion.recovery.ts';
import { makePdf } from './fixtures/make-pdf.ts';

// The whole pipeline: upload -> queue (Redis) -> worker -> chunks + embeddings + topics in Postgres -> status.
// The language model is a fake (create-app.ts): two topics, "Topic one" and "Topic two".
// Needs Docker's Postgres and Redis running.
describe('Ingestion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let token: string;
  let userId: string;
  const email = `e2e-${randomUUID()}@example.com`;

  const upload = async (file: Buffer, name: string) =>
    documentSchema.parse(
      (
        await request(app.getHttpServer())
          .post('/api/documents')
          .set('Authorization', `Bearer ${token}`)
          .attach('file', file, name)
          .expect(201)
      ).body,
    );

  // Polls GET /documents/:id like the UI does, until the worker has finished.
  const waitUntilProcessed = async (id: string): Promise<DocumentDetailDto> => {
    for (let i = 0; i < 100; i++) {
      const res = await request(app.getHttpServer()).get(`/api/documents/${id}`).set('Authorization', `Bearer ${token}`);
      const doc = documentDetailSchema.parse(res.body);
      if (doc.status !== 'processing') return doc;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`document ${id} still processing after 20 s`);
  };

  const chunksOf = (id: string) =>
    db.select().from(chunks).where(eq(chunks.documentId, id)).orderBy(asc(chunks.position));

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    ({ accessToken: token, user: { id: userId } } = authResponseSchema.parse(res.body));
  });

  afterAll(async () => {
    const rows = await db
      .select({ key: documents.filePath })
      .from(documents)
      .innerJoin(users, eq(users.id, documents.userId))
      .where(eq(users.email, email));
    if (rows.length) await app.get(StorageDisk).delete(rows.map((r) => r.key));
    await db.delete(users).where(inArray(users.email, [email])); // cascades to documents and chunks
    await app.close();
  });

  it('turns a PDF into chunks with page numbers, drops the repeated header, reports the empty page', async () => {
    const body = (topic: string) => `${topic} is explained on this page in enough words to count as text.`;
    const pdf = makePdf([
      ['Thermodynamics - Lecture 5', body('Entropy'), 'Page 1 of 4'],
      [], // a scanned page: no text layer
      ['Thermodynamics - Lecture 5', body('Enthalpy'), 'Page 3 of 4'],
      ['Thermodynamics - Lecture 5', body('Gibbs free energy'), 'Page 4 of 4'],
    ]);
    const created = await upload(pdf, 'lecture5.pdf');
    expect(created.status).toBe('processing'); // the upload answers before processing

    const doc = await waitUntilProcessed(created.id);
    expect(doc).toMatchObject({ status: 'ready', pageCount: 4, emptyPages: [2], error: null });

    const rows = await chunksOf(doc.id);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toMatchObject({ position: 0, pageStart: 1, pageEnd: 4 });
    expect(rows[0]!.embedding).toHaveLength(384); // step 3: every chunk has its vector
    const all = rows.map((r) => r.text).join('\n');
    expect(all).toContain('Gibbs free energy');
    expect(all).not.toContain('Thermodynamics - Lecture 5'); // header removed
    expect(all).not.toMatch(/Page \d of 4/); // footer removed

    // Step 4: one chunk, so one topic, covering the pages of that chunk.
    expect(doc.topicCount).toBe(1);
    expect(doc.topics).toEqual([
      { id: expect.any(String), name: 'Topic one', summary: 'Everything.', pageStart: 1, pageEnd: 4, chunkCount: 1, cardsStatus: 'none', cardCount: 0 },
    ]);
    expect(rows[0]!.topicId).toBe(doc.topics[0]!.id);
  });

  it('groups a longer document into topics; every chunk gets one, and the list shows the count (FR-8)', async () => {
    const sentence = 'The Krebs cycle oxidises acetyl-CoA to carbon dioxide and makes NADH for the electron chain. ';
    const pdf = makePdf(Array.from({ length: 6 }, () => Array.from({ length: 25 }, () => sentence))); // 25 lines a page
    const doc = await waitUntilProcessed((await upload(pdf, 'krebs.pdf')).id);
    const rows = await chunksOf(doc.id);
    expect(rows.length).toBeGreaterThan(2);
    expect(doc.topics.map((t) => t.name)).toEqual(['Topic one', 'Topic two']);
    expect(doc.topics.reduce((sum, t) => sum + t.chunkCount, 0)).toBe(rows.length);
    expect(rows.every((r) => r.topicId !== null)).toBe(true);
    expect(doc.topics[0]!.pageStart).toBe(1);

    const list = documentListSchema.parse(
      (await request(app.getHttpServer()).get('/api/documents').set('Authorization', `Bearer ${token}`)).body,
    );
    expect(list.find((d) => d.id === doc.id)!.topicCount).toBe(2);
  });

  it('leaves the reference list out of topics, but keeps it searchable (Phase 6 checkpoint)', async () => {
    const sentence = 'The Krebs cycle oxidises acetyl-CoA to carbon dioxide and makes NADH for the electron chain. ';
    const reference = '12. Smith J, Jones K (2008). "Cell respiration". J Biol. 4 (2): 1-9. doi:10.1016/j.jb.2008.01.001. PMID 1234567.';
    const pdf = makePdf([
      ...Array.from({ length: 4 }, () => Array.from({ length: 25 }, () => sentence)),
      ...Array.from({ length: 2 }, () => Array.from({ length: 25 }, () => reference)),
    ]);
    const doc = await waitUntilProcessed((await upload(pdf, 'krebs-with-references.pdf')).id);
    const rows = await chunksOf(doc.id);
    const references = rows.filter((r) => r.topicId === null);

    expect(references.length).toBeGreaterThan(0);
    expect(references.every((r) => r.text.includes('doi:10.1016'))).toBe(true);
    expect(references.every((r) => r.embedding.length === 384)).toBe(true); // still searchable
    expect(rows[0]!.topicId).not.toBeNull(); // the study text has its topics
    expect(doc.topics.reduce((sum, t) => sum + t.chunkCount, 0)).toBe(rows.length - references.length);
  });

  it('keeps the document ready, without topics, when every language model fails', async () => {
    const pdf = makePdf([[`Notes about osmosis and diffusion. ${FAIL_TOPICS_MARKER}`]]);
    const doc = await waitUntilProcessed((await upload(pdf, 'no-topics.pdf')).id);
    expect(doc).toMatchObject({ status: 'ready', topicCount: 0, topics: [] });
    const rows = await chunksOf(doc.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.topicId).toBeNull(); // searchable, just not in a topic
  });

  it('"Find topics" processes a document without topics again', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const sentence = 'Osmosis moves water across a membrane towards the side with more dissolved salt. ';
    const processed = await waitUntilProcessed((await upload(makePdf([Array.from({ length: 25 }, () => sentence)]), 'osmosis.pdf')).id);
    // As if every model had failed: no topics (chunks.topic_id goes NULL by its foreign key).
    // Not done by failing the fake model: any test file's worker may run the job, so a switch in
    // this process would not reach it.
    await db.delete(topics).where(eq(topics.documentId, processed.id));
    const doc = documentDetailSchema.parse((await request(app.getHttpServer()).get(`/api/documents/${processed.id}`).set(auth)).body);
    expect(doc).toMatchObject({ status: 'ready', topicCount: 0 });

    const res = await request(app.getHttpServer()).post(`/api/documents/${doc.id}/topics`).set(auth).expect(202);
    expect(documentSchema.parse(res.body).status).toBe('processing'); // queued, not done
    const again = await waitUntilProcessed(doc.id);
    expect(again).toMatchObject({ status: 'ready', topicCount: 1 });
    expect((await chunksOf(doc.id)).every((r) => r.topicId === again.topics[0]!.id)).toBe(true);

    // Only for a document without topics: a second click would replace the chunks cards point at.
    const twice = await request(app.getHttpServer()).post(`/api/documents/${doc.id}/topics`).set(auth).expect(409);
    expect(twice.body.message).toBe('This document already has topics.');
    await request(app.getHttpServer()).post(`/api/documents/${randomUUID()}/topics`).set(auth).expect(404);
  });

  it('fails a PDF with no text at all (a scanned PDF, FR-6)', async () => {
    const doc = await waitUntilProcessed((await upload(makePdf([[], []]), 'scan.pdf')).id);
    expect(doc.status).toBe('failed');
    expect(doc.error).toBe('No selectable text found. Upload a text-based PDF or paste the notes instead.');
    expect(await chunksOf(doc.id)).toEqual([]);
  });

  it('fails a damaged file with a message, without retrying', async () => {
    const fake = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60, 1)]);
    const doc = await waitUntilProcessed((await upload(fake, 'broken.docx')).id);
    expect(doc).toMatchObject({ status: 'failed', error: 'This Word file could not be read. It may be damaged; try saving it again.' });
  });

  it('processes a real Word file', async () => {
    const mammothDir = dirname(createRequire(import.meta.url).resolve('mammoth/package.json'));
    const docx = readFileSync(join(mammothDir, 'test', 'test-data', 'single-paragraph.docx'));
    const doc = await waitUntilProcessed((await upload(docx, 'paragraph.docx')).id);
    expect(doc).toMatchObject({ status: 'ready', pageCount: 1, emptyPages: [] });
    expect((await chunksOf(doc.id))[0]!.text).toBe('Walking on imported air');
  });

  it('processes pasted notes, cut into ~3,000-character pages', async () => {
    const paragraph = 'The Krebs cycle oxidises acetyl-CoA to carbon dioxide and makes NADH. '.repeat(10); // ~700 chars
    const text = Array.from({ length: 6 }, () => paragraph.trim()).join('\n\n'); // ~4,200 chars
    const res = await request(app.getHttpServer())
      .post('/api/documents/text')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Krebs cycle', text })
      .expect(201);
    const doc = await waitUntilProcessed(res.body.id);
    expect(doc).toMatchObject({ status: 'ready', pageCount: 2 });
  });

  it('recovery re-processes a document left in processing, even with its old finished job in Redis', async () => {
    const doc = await waitUntilProcessed((await upload(makePdf([['Notes about heat engines and efficiency.']]), 'r.pdf')).id);
    expect(doc.status).toBe('ready');
    // What migration 0004 did to existing documents: back to 'processing', chunks gone.
    await db.delete(chunks).where(eq(chunks.documentId, doc.id));
    await db.update(documents).set({ status: 'processing' }).where(eq(documents.id, doc.id));

    await app.get(IngestionRecovery).requeueStuck(userId); // what start-up runs, for this test's user only
    expect((await waitUntilProcessed(doc.id)).status).toBe('ready');
    expect((await chunksOf(doc.id)).length).toBe(1);
  });

  it('deleting a document deletes its chunks, cards, questions and answers (FR-7)', async () => {
    const doc = await waitUntilProcessed((await upload(makePdf([['Some notes about entropy and heat.']]), 'x.pdf')).id);
    const [chunk] = await chunksOf(doc.id);
    const topicId = doc.topics[0]!.id;
    // Written straight to the database: the cards and quiz APIs come in later steps.
    const [card] = await db.insert(cards).values({ topicId, chunkId: chunk!.id, front: 'Q', back: 'A', sourcePage: 1, createdBy: 'ai' }).returning();
    const [quiz] = await db.insert(quizzes).values({ userId }).returning();
    const [question] = await db
      .insert(questions)
      .values({ quizId: quiz!.id, topicId, chunkId: chunk!.id, position: 0, type: 'true_false', prompt: 'Heat flows from hot to cold.', options: ['True', 'False'], correctIndex: 0, explanation: 'p. 1', sourcePage: 1, difficulty: 'easy' })
      .returning();
    await db.insert(answers).values({ questionId: question!.id, userId, chosenIndex: 0, isCorrect: true });

    await request(app.getHttpServer()).delete(`/api/documents/${doc.id}`).set('Authorization', `Bearer ${token}`).expect(204);
    expect(await chunksOf(doc.id)).toEqual([]);
    expect(await db.select().from(cards).where(eq(cards.id, card!.id))).toEqual([]);
    expect(await db.select().from(questions).where(eq(questions.id, question!.id))).toEqual([]);
    expect(await db.select().from(answers).where(eq(answers.questionId, question!.id))).toEqual([]);
    // The quiz itself stays (it may hold questions about other documents); deleting the user removes it.
    expect(await db.select().from(quizzes).where(eq(quizzes.id, quiz!.id))).toHaveLength(1);
  });

  it('a question can be answered once: the database refuses a second answer', async () => {
    const doc = await waitUntilProcessed((await upload(makePdf([['Notes about osmosis and water.']]), 'y.pdf')).id);
    const [quiz] = await db.insert(quizzes).values({ userId }).returning();
    const [question] = await db
      .insert(questions)
      .values({ quizId: quiz!.id, topicId: doc.topics[0]!.id, position: 0, type: 'true_false', prompt: 'Water moves.', options: ['True', 'False'], correctIndex: 0, explanation: '-', sourcePage: 1, difficulty: 'easy' })
      .returning();
    await db.insert(answers).values({ questionId: question!.id, userId, chosenIndex: 0, isCorrect: true });
    await expect(db.insert(answers).values({ questionId: question!.id, userId, chosenIndex: 1, isCorrect: false })).rejects.toMatchObject({
      cause: { code: '23505' }, // unique_violation, which the error filter turns into 409
    });
  });
});
