import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { asc, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, documentSchema, type DocumentDto } from 'core';
import { AppModule } from '../src/app.module.ts';
import { configureApp } from '../src/app.setup.ts';
import type { Database } from '../src/db/db.module.ts';
import { chunks, documents, users } from '../src/db/schema.ts';
import { IngestionRecovery } from '../src/ingestion/ingestion.recovery.ts';
import { makePdf } from './fixtures/make-pdf.ts';

// The whole pipeline: upload -> queue (Redis) -> worker -> chunks + embeddings in Postgres -> status.
// Needs Docker's Postgres and Redis running.
describe('Ingestion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let token: string;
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
  const waitUntilProcessed = async (id: string): Promise<DocumentDto> => {
    for (let i = 0; i < 100; i++) {
      const res = await request(app.getHttpServer()).get(`/api/documents/${id}`).set('Authorization', `Bearer ${token}`);
      const doc = documentSchema.parse(res.body);
      if (doc.status !== 'processing') return doc;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`document ${id} still processing after 20 s`);
  };

  const chunksOf = (id: string) =>
    db.select().from(chunks).where(eq(chunks.documentId, id)).orderBy(asc(chunks.position));

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get<Database>(getDrizzleToken());
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    token = authResponseSchema.parse(res.body).accessToken;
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

    await app.get(IngestionRecovery).onApplicationBootstrap(); // what runs on start-up
    expect((await waitUntilProcessed(doc.id)).status).toBe('ready');
    expect((await chunksOf(doc.id)).length).toBe(1);
  });

  it('deleting a document deletes its chunks (FR-7)', async () => {
    const doc = await waitUntilProcessed((await upload(makePdf([['Some notes about entropy and heat.']]), 'x.pdf')).id);
    expect((await chunksOf(doc.id)).length).toBe(1);
    await request(app.getHttpServer()).delete(`/api/documents/${doc.id}`).set('Authorization', `Bearer ${token}`).expect(204);
    expect(await chunksOf(doc.id)).toEqual([]);
  });
});
