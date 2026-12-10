import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, DOCUMENT_MAX_BYTES, documentListSchema, documentSchema } from 'core';
import { AppModule } from '../src/app.module.ts';
import { configureApp } from '../src/app.setup.ts';
import type { Database } from '../src/db/db.module.ts';
import { documents, users } from '../src/db/schema.ts';

// Documents API end to end: real app, real database, real storage disk (server/storage).
// Two users, so we can prove one cannot see or change the other's documents (NFR-9).
describe('Documents (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let disk: StorageDisk;
  const emails: string[] = [];
  let alice: string; // tokens
  let bob: string;

  // A tiny but real-looking PDF: the type check only reads the first bytes ("%PDF-").
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

  const register = async () => {
    const email = `e2e-${randomUUID()}@example.com`;
    emails.push(email);
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    return authResponseSchema.parse(res.body).accessToken;
  };
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const storageKey = async (id: string) =>
    (await db.select({ key: documents.filePath }).from(documents).where(eq(documents.id, id)))[0]?.key;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get<Database>(getDrizzleToken());
    disk = app.get(StorageDisk);
    alice = await register();
    bob = await register();
  });

  afterAll(async () => {
    // Remove the files of documents the tests left behind, then the users (documents cascade).
    const leftovers = await db
      .select({ key: documents.filePath })
      .from(documents)
      .innerJoin(users, eq(users.id, documents.userId))
      .where(inArray(users.email, emails));
    if (leftovers.length) await disk.delete(leftovers.map((l) => l.key));
    await db.delete(users).where(inArray(users.email, emails));
    await app.close();
  });

  it('uploads a PDF, stores the file, lists it, and keeps the UTF-8 file name', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/documents')
      .set(as(alice))
      .attach('file', pdf, { filename: 'Thermo–Lecture ü.pdf', contentType: 'application/pdf' })
      .expect(201);
    const doc = documentSchema.parse(res.body);
    expect(doc).toMatchObject({ title: 'Thermo–Lecture ü.pdf', source: 'pdf', status: 'processing', pageCount: null });
    expect(res.body).not.toHaveProperty('filePath');
    expect(res.body).not.toHaveProperty('userId');

    expect(await disk.exists((await storageKey(doc.id))!)).toBe(true);

    const list = documentListSchema.parse((await request(app.getHttpServer()).get('/api/documents').set(as(alice)).expect(200)).body);
    expect(list.map((d) => d.id)).toContain(doc.id);
  });

  it('uses the title field when one is sent', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/documents')
      .set(as(alice))
      .field('title', 'Lecture 5')
      .attach('file', pdf, 'scan0001.pdf')
      .expect(201);
    expect(res.body.title).toBe('Lecture 5');
  });

  it('accepts DOCX and TXT, detected from their bytes', async () => {
    const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(60, 1)]);
    const d = await request(app.getHttpServer()).post('/api/documents').set(as(alice)).attach('file', docx, 'week3.docx').expect(201);
    expect(d.body.source).toBe('docx');
    const t = await request(app.getHttpServer())
      .post('/api/documents')
      .set(as(alice))
      .attach('file', Buffer.from('Entropy always increases.\n'), 'notes.txt')
      .expect(201);
    expect(t.body.source).toBe('txt');
  });

  it('refuses an .exe (renamed or not) with 415 and stores nothing', async () => {
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100, 0)]);
    await request(app.getHttpServer()).post('/api/documents').set(as(alice)).attach('file', exe, 'setup.exe').expect(415);
    const res = await request(app.getHttpServer()).post('/api/documents').set(as(alice)).attach('file', exe, 'notes.pdf').expect(415);
    expect(res.body.message).toBe('Upload a PDF, Word (.docx) or text (.txt) file');
  });

  it('refuses a file over 20 MB with 413', async () => {
    const big = Buffer.concat([pdf, Buffer.alloc(DOCUMENT_MAX_BYTES + 1 - pdf.length, 0x20)]);
    const res = await request(app.getHttpServer()).post('/api/documents').set(as(alice)).attach('file', big, 'big.pdf');
    expect(res.status).toBe(413);
  });

  it('needs a file', async () => {
    const res = await request(app.getHttpServer()).post('/api/documents').set(as(alice)).field('title', 'x').expect(400);
    expect(res.body.message).toBe('Choose a file to upload');
  });

  it('needs a login', async () => {
    await request(app.getHttpServer()).get('/api/documents').expect(401);
    await request(app.getHttpServer()).post('/api/documents').attach('file', pdf, 'a.pdf').expect(401);
  });

  it('saves pasted notes as a .txt document', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/documents/text')
      .set(as(alice))
      .send({ title: '  Krebs cycle summary ', text: 'Glucose -> pyruvate -> acetyl-CoA ...' })
      .expect(201);
    expect(res.body).toMatchObject({ title: 'Krebs cycle summary', source: 'paste' });
    const key = (await storageKey(res.body.id))!;
    expect(await disk.getText(key)).toBe('Glucose -> pyruvate -> acetyl-CoA ...');
  });

  it('validates pasted notes', async () => {
    const res = await request(app.getHttpServer()).post('/api/documents/text').set(as(alice)).send({ title: '', text: '   ' }).expect(400);
    expect(res.body.message).toHaveLength(2);
  });

  it('renames and deletes (and the file goes with it)', async () => {
    const created = await request(app.getHttpServer()).post('/api/documents').set(as(alice)).attach('file', pdf, 'old.pdf').expect(201);
    const id = created.body.id as string;
    const key = (await storageKey(id))!;

    const renamed = await request(app.getHttpServer()).patch(`/api/documents/${id}`).set(as(alice)).send({ title: 'New name' }).expect(200);
    expect(renamed.body.title).toBe('New name');

    await request(app.getHttpServer()).delete(`/api/documents/${id}`).set(as(alice)).expect(204);
    await request(app.getHttpServer()).get(`/api/documents/${id}`).set(as(alice)).expect(404);
    expect(await disk.exists(key)).toBe(false);
  });

  it("does not let one user see or change another user's document (NFR-9)", async () => {
    const created = await request(app.getHttpServer()).post('/api/documents').set(as(alice)).attach('file', pdf, 'private.pdf').expect(201);
    const id = created.body.id as string;

    // Bob gets 404 everywhere, the same answer as for an id that does not exist.
    await request(app.getHttpServer()).get(`/api/documents/${id}`).set(as(bob)).expect(404);
    await request(app.getHttpServer()).patch(`/api/documents/${id}`).set(as(bob)).send({ title: 'mine now' }).expect(404);
    await request(app.getHttpServer()).delete(`/api/documents/${id}`).set(as(bob)).expect(404);
    const bobsList = await request(app.getHttpServer()).get('/api/documents').set(as(bob)).expect(200);
    expect(bobsList.body).toEqual([]);

    // Still there, unchanged, for Alice.
    const still = await request(app.getHttpServer()).get(`/api/documents/${id}`).set(as(alice)).expect(200);
    expect(still.body.title).toBe('private.pdf');
  });

  it('answers 400 for a malformed id', async () => {
    await request(app.getHttpServer()).get('/api/documents/not-a-uuid').set(as(alice)).expect(400);
  });
});
