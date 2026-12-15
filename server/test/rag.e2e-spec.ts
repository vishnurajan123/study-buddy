import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, chunkSourceSchema, documentDetailSchema, documentSchema } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { documents, users } from '../src/db/schema.ts';
import { SearchService } from '../src/rag/search.service.ts';
import { createTestApp } from './create-app.ts';

// Search over a user's notes, and the source text behind a citation. Two users: search and
// GET /chunks/:id must never show one user's notes to the other (NFR-9).
describe('RAG search (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let search: SearchService;
  const emails = [`e2e-${randomUUID()}@example.com`, `e2e-${randomUUID()}@example.com`];
  const users_: { id: string; token: string }[] = [];
  let photosynthesisId: string;
  let steamId: string;

  const paste = async (token: string, title: string, text: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/documents/text')
      .set('Authorization', `Bearer ${token}`)
      .send({ title, text })
      .expect(201);
    const { id } = documentSchema.parse(res.body);
    for (let i = 0; i < 100; i++) {
      const doc = documentDetailSchema.parse(
        (await request(app.getHttpServer()).get(`/api/documents/${id}`).set('Authorization', `Bearer ${token}`)).body,
      );
      if (doc.status === 'ready') return id;
      if (doc.status === 'failed') throw new Error(doc.error ?? 'failed');
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`document ${id} still processing after 20 s`);
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    search = app.get(SearchService);
    for (const email of emails) {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ email, password: 'correct horse battery' })
        .expect(201);
      const { accessToken, user } = authResponseSchema.parse(res.body);
      users_.push({ id: user.id, token: accessToken });
    }
    photosynthesisId = await paste(
      users_[0]!.token,
      'Plant biology',
      'Photosynthesis happens in the chloroplasts of plant cells. Chlorophyll absorbs red and blue light. ' +
        'The light reactions split water and release oxygen; the Calvin cycle then fixes carbon dioxide into sugar.',
    );
    steamId = await paste(
      users_[0]!.token,
      'History of engines',
      'The steam engine turns the heat of burning coal into mechanical work. Water is boiled in a boiler ' +
        '(the XR-7 model), and the expanding steam pushes a piston back and forth inside a cylinder.',
    );
  }, 60_000);

  afterAll(async () => {
    const rows = await db
      .select({ key: documents.filePath })
      .from(documents)
      .innerJoin(users, eq(users.id, documents.userId))
      .where(inArray(users.email, emails));
    if (rows.length) await app.get(StorageDisk).delete(rows.map((r) => r.key));
    await db.delete(users).where(inArray(users.email, emails)); // cascades to documents and chunks
    await app.close();
  });

  it('ranks the chunk that answers the question first', async () => {
    const hits = await search.search(users_[0]!.id, 'Which part of the cell does photosynthesis take place in?');
    expect(hits.map((h) => h.documentId)).toEqual([photosynthesisId, steamId]);
    expect(hits[0]).toMatchObject({ documentTitle: 'Plant biology', pageStart: 1, pageEnd: 1 });
    expect(hits[0]!.score).toBeGreaterThan(hits[1]!.score);

    const engine = await search.search(users_[0]!.id, 'How does a piston move?');
    expect(engine[0]!.documentId).toBe(steamId);
  });

  it('keyword search matches any word of the question, stemmed', async () => {
    // "boilers" and "pistons" (plural) match "boiler" and "piston": both become the same lexeme.
    // Only one of the words has to be in a chunk (OR), and the vector list is not involved.
    const { keyword } = await search.candidates(users_[0]!.id, 'Which boilers use the XR-7?');
    expect(keyword.map((c) => c.documentId)).toEqual([steamId]);
    // A question of stop words only has no keywords: an empty list, not an SQL error.
    expect((await search.candidates(users_[0]!.id, 'what is it about?')).keyword).toEqual([]);
  });

  it('searches one document when asked to', async () => {
    const hits = await search.search(users_[0]!.id, 'How does a piston move?', { documentId: photosynthesisId });
    expect(hits.map((h) => h.documentId)).toEqual([photosynthesisId]);
  });

  it("never returns another user's chunks", async () => {
    expect(await search.search(users_[1]!.id, 'photosynthesis chloroplasts')).toEqual([]);
    // Even when the other user's document id is given.
    expect(await search.search(users_[1]!.id, 'photosynthesis', { documentId: photosynthesisId })).toEqual([]);
  });

  it('GET /chunks/:id returns the source text to its owner only', async () => {
    const [hit] = await search.search(users_[0]!.id, 'chlorophyll');
    const res = await request(app.getHttpServer())
      .get(`/api/chunks/${hit!.id}`)
      .set('Authorization', `Bearer ${users_[0]!.token}`)
      .expect(200);
    expect(chunkSourceSchema.parse(res.body)).toEqual({
      id: hit!.id,
      documentId: photosynthesisId,
      documentTitle: 'Plant biology',
      pageStart: 1,
      pageEnd: 1,
      text: expect.stringContaining('Chlorophyll absorbs red and blue light.'),
    });

    await request(app.getHttpServer())
      .get(`/api/chunks/${hit!.id}`)
      .set('Authorization', `Bearer ${users_[1]!.token}`)
      .expect(404);
    await request(app.getHttpServer()).get(`/api/chunks/${hit!.id}`).expect(401);
    await request(app.getHttpServer())
      .get('/api/chunks/not-a-uuid')
      .set('Authorization', `Bearer ${users_[0]!.token}`)
      .expect(400);
  });
});
