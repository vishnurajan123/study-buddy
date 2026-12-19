import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, cardSchema, documentDetailSchema, documentSchema, quizSchema } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { cardReviews, chunks, documents, users } from '../src/db/schema.ts';
import { createTestApp } from './create-app.ts';

// NFR-9 in one place: user A owns one of everything (document, topic, excerpt, card, review state,
// quiz, answer); user B then calls EVERY route of the API with A's ids. Each module's own e2e file
// checks some of this; this file checks all of it, and fails when a new route is added without a
// line in the table below, so a forgotten ownership check cannot slip in unnoticed.
//
// A refusal is 404, never 403: "not yours" looks exactly like "does not exist", so B cannot even
// learn that an id is real.
describe('Security: one user cannot reach another user\'s data (NFR-9)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const emails = { a: `e2e-${randomUUID()}@example.com`, b: `e2e-${randomUUID()}@example.com` };
  const tokens = { a: '', b: '' };
  // A's things, filled in beforeAll.
  const a = { documentId: '', topicId: '', chunkId: '', cardId: '', quizId: '', questionId: '' };

  const send = (token: string | undefined, method: string, url: string, body?: object) => {
    const r = request(app.getHttpServer())[method.toLowerCase() as 'get'](`/api${url}`);
    if (token) r.set('Authorization', `Bearer ${token}`);
    return body ? r.send(body) : r;
  };
  const asA = (method: string, url: string, body?: object) => send(tokens.a, method, url, body);
  const asB = (method: string, url: string, body?: object) => send(tokens.b, method, url, body);

  // Everything A can see about their own data. Compared before and after B's attempts: if any of
  // B's calls changed something, this differs.
  const snapshotOfA = async () => ({
    document: (await asA('GET', `/documents/${a.documentId}`).expect(200)).body,
    topic: (await asA('GET', `/topics/${a.topicId}`).expect(200)).body,
    cards: (await asA('GET', `/cards?topicId=${a.topicId}`).expect(200)).body,
    chunk: (await asA('GET', `/chunks/${a.chunkId}`).expect(200)).body,
    quiz: (await asA('GET', `/quizzes/${a.quizId}`).expect(200)).body,
    review: await db.select().from(cardReviews).where(eq(cardReviews.cardId, a.cardId)),
  });

  // Every route of the API. `foreign` = B calls it with A's ids and must get 404. `own` = the route
  // takes no id of someone else's (it lists or creates the caller's own things); B calls it and A's
  // ids must not appear anywhere in the answer. `open` = needs no login on purpose.
  type Route = { method: string; path: string } & (
    | { kind: 'foreign'; url: () => string; body?: () => object }
    | { kind: 'own'; url: () => string; body?: () => object; status: number }
    | { kind: 'open' }
  );
  const routes: Route[] = [
    { method: 'GET', path: '/api', kind: 'open' },
    { method: 'GET', path: '/api/health', kind: 'open' },
    { method: 'POST', path: '/api/auth/register', kind: 'open' },
    { method: 'POST', path: '/api/auth/login', kind: 'open' },
    { method: 'GET', path: '/api/auth/demo', kind: 'open' },
    { method: 'POST', path: '/api/auth/demo', kind: 'open' }, // a token for the shared demo account, on purpose (test/demo.e2e-spec.ts)
    { method: 'GET', path: '/api/auth/me', kind: 'own', url: () => '/auth/me', status: 200 },

    { method: 'GET', path: '/api/documents', kind: 'own', url: () => '/documents', status: 200 },
    { method: 'GET', path: '/api/documents/:id', kind: 'foreign', url: () => `/documents/${a.documentId}` },
    { method: 'PATCH', path: '/api/documents/:id', kind: 'foreign', url: () => `/documents/${a.documentId}`, body: () => ({ title: 'mine now' }) },
    { method: 'DELETE', path: '/api/documents/:id', kind: 'foreign', url: () => `/documents/${a.documentId}` },
    { method: 'POST', path: '/api/documents/:id/topics', kind: 'foreign', url: () => `/documents/${a.documentId}/topics` },
    // Uploads create B's own document; checked here only for not leaking A's ids in the answer.
    { method: 'POST', path: '/api/documents/text', kind: 'own', url: () => '/documents/text', body: () => ({ title: 'B notes', text: 'B has their own notes.' }), status: 201 },
    // A multipart upload with no file is refused before anything is stored (400).
    { method: 'POST', path: '/api/documents', kind: 'own', url: () => '/documents', status: 400 },

    { method: 'GET', path: '/api/topics/:id', kind: 'foreign', url: () => `/topics/${a.topicId}` },
    { method: 'POST', path: '/api/topics/:id/cards/generate', kind: 'foreign', url: () => `/topics/${a.topicId}/cards/generate` },
    { method: 'GET', path: '/api/chunks/:id', kind: 'foreign', url: () => `/chunks/${a.chunkId}` },

    { method: 'GET', path: '/api/cards', kind: 'foreign', url: () => `/cards?topicId=${a.topicId}` },
    { method: 'POST', path: '/api/cards', kind: 'foreign', url: () => '/cards', body: () => ({ topicId: a.topicId, front: 'Q?', back: 'A.' }) },
    { method: 'PATCH', path: '/api/cards/:id', kind: 'foreign', url: () => `/cards/${a.cardId}`, body: () => ({ back: 'Changed' }) },
    { method: 'DELETE', path: '/api/cards/:id', kind: 'foreign', url: () => `/cards/${a.cardId}` },
    { method: 'POST', path: '/api/cards/:id/report', kind: 'foreign', url: () => `/cards/${a.cardId}/report` },

    { method: 'GET', path: '/api/quizzes', kind: 'own', url: () => '/quizzes', status: 200 },
    { method: 'POST', path: '/api/quizzes', kind: 'foreign', url: () => '/quizzes', body: () => ({ topicIds: [a.topicId] }) },
    { method: 'GET', path: '/api/quizzes/:id', kind: 'foreign', url: () => `/quizzes/${a.quizId}` },
    { method: 'POST', path: '/api/quizzes/:id/answers', kind: 'foreign', url: () => `/quizzes/${a.quizId}/answers`, body: () => ({ questionId: a.questionId, chosenIndex: 0 }) },

    { method: 'GET', path: '/api/review/queue', kind: 'own', url: () => '/review/queue', status: 200 },
    { method: 'POST', path: '/api/review/:cardId', kind: 'foreign', url: () => `/review/${a.cardId}`, body: () => ({ grade: 1 }) },
    { method: 'GET', path: '/api/dashboard', kind: 'own', url: () => '/dashboard', status: 200 },

    // Chat with A's document id: B's search is limited to B's documents, so nothing of A's is used.
    {
      method: 'POST',
      path: '/api/chat',
      kind: 'own',
      url: () => '/chat',
      body: () => ({ messages: [{ id: randomUUID(), role: 'user', parts: [{ type: 'text', text: 'What does mitochondria make?' }] }], documentId: a.documentId }),
      status: 200,
    },
  ];
  const key = (method: string, path: string) => `${method} ${path}`;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    for (const who of ['a', 'b'] as const) {
      const res = await request(app.getHttpServer()).post('/api/auth/register').send({ email: emails[who], password: 'correct horse battery' }).expect(201);
      tokens[who] = authResponseSchema.parse(res.body).accessToken;
    }

    // A's document goes through the real pipeline (chunks, embeddings, fake topics).
    const pasted = await asA('POST', '/documents/text', {
      title: 'Cell biology',
      text: 'Mitochondria make most of the ATP of a cell. Their inner membrane holds the electron transport chain, which pumps protons.',
    }).expect(201);
    a.documentId = documentSchema.parse(pasted.body).id;
    for (let i = 0; i < 150; i++) {
      const doc = documentDetailSchema.parse((await asA('GET', `/documents/${a.documentId}`)).body);
      if (doc.status === 'ready' && doc.topics.length) {
        a.topicId = doc.topics[0]!.id;
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(a.topicId).not.toBe('');
    const [chunk] = await db.select({ id: chunks.id }).from(chunks).where(eq(chunks.documentId, a.documentId));
    a.chunkId = chunk!.id;

    a.cardId = cardSchema.parse((await asA('POST', '/cards', { topicId: a.topicId, front: 'What makes ATP?', back: 'Mitochondria.' }).expect(201)).body).id;
    await asA('POST', `/review/${a.cardId}`, { grade: 4 }).expect(201);
    const quiz = quizSchema.parse((await asA('POST', '/quizzes', { topicIds: [a.topicId] }).expect(201)).body);
    a.quizId = quiz.id;
    a.questionId = quiz.questions[1]!.id; // [0] gets answered by A below, [1] stays open for B to try
    await asA('POST', `/quizzes/${quiz.id}/answers`, { questionId: quiz.questions[0]!.id, chosenIndex: 0 }).expect(201);
  }, 60_000);

  afterAll(async () => {
    const rows = await db
      .select({ key: documents.filePath })
      .from(documents)
      .innerJoin(users, eq(users.id, documents.userId))
      .where(inArray(users.email, Object.values(emails)));
    if (rows.length) await app.get(StorageDisk).delete(rows.map((r) => r.key));
    await db.delete(users).where(inArray(users.email, Object.values(emails))); // cascades to everything else
    await app.close();
  });

  it('has a line in the table for every route of the API', () => {
    // Express (under Nest) keeps every registered route in its router; Nest adds them all at init.
    type Layer = { route?: { path: string; methods: Record<string, boolean> } };
    const express = app.getHttpAdapter().getInstance() as { router: { stack: Layer[] } };
    const registered = express.router.stack
      .filter((layer) => layer.route)
      .flatMap((layer) => Object.keys(layer.route!.methods).map((m) => key(m.toUpperCase(), layer.route!.path)));
    expect(registered.length).toBeGreaterThan(20);
    expect([...new Set(registered)].sort()).toEqual(routes.map((r) => key(r.method, r.path)).sort());
  });

  it('answers 404 to B for every route that takes one of A\'s ids, and changes nothing of A\'s', async () => {
    const before = await snapshotOfA();
    for (const route of routes) {
      if (route.kind !== 'foreign') continue;
      const res = await asB(route.method, route.url(), route.body?.());
      expect({ route: key(route.method, route.path), status: res.status }).toEqual({ route: key(route.method, route.path), status: 404 });
      // The refusal says nothing about A's thing either.
      expect(JSON.stringify(res.body)).not.toMatch(/Mitochondria|Cell biology/);
    }
    expect(await snapshotOfA()).toEqual(before);
  });

  it('never shows A\'s ids or text in what B lists, creates or asks', async () => {
    const secrets = [...Object.values(a), 'Mitochondria make most', 'Cell biology'];
    for (const route of routes) {
      if (route.kind !== 'own') continue;
      const res = await asB(route.method, route.url(), route.body?.());
      expect({ route: key(route.method, route.path), status: res.status }).toEqual({ route: key(route.method, route.path), status: route.status });
      const seen = res.text; // raw body: also covers the chat stream
      for (const secret of secrets) expect({ route: key(route.method, route.path), leaks: seen.includes(secret) }).toEqual({ route: key(route.method, route.path), leaks: false });
    }
  });

  it('answers 401 to every route but the open ones when there is no token, or a forged one', async () => {
    const forged = `${tokens.a.slice(0, -4)}AAAA`; // A's token with its signature changed
    for (const route of routes) {
      if (route.kind === 'open') continue;
      for (const token of [undefined, forged, 'garbage']) {
        const res = await send(token, route.method, route.url(), route.body?.());
        expect({ route: key(route.method, route.path), status: res.status }).toEqual({ route: key(route.method, route.path), status: 401 });
      }
    }
  });
});
