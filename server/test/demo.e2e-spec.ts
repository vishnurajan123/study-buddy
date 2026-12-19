import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, demoStatusSchema, documentSchema } from 'core';
import { createTestApp } from './create-app.ts';
import type { Database } from '../src/db/db.module.ts';
import { users } from '../src/db/schema.ts';

// The shared demo account (Phase 7 step 5). DEMO_EMAIL is set in vitest.config.ts. The account is
// made here with a normal register (the seed script needs the real language models).
const DEMO_EMAIL = 'demo@studybuddy.test';

describe('Demo account (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const removeDemo = () => db.delete(users).where(eq(users.email, DEMO_EMAIL));

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    await removeDemo(); // left over from a run that crashed
  });

  afterAll(async () => {
    await removeDemo(); // its documents go with it (cascade)
    await app.close();
  });

  it('is offered only once the demo user exists, and logs in without a password', async () => {
    const server = app.getHttpServer();
    expect(demoStatusSchema.parse((await request(server).get('/api/auth/demo').expect(200)).body)).toEqual({ available: false });
    await request(server).post('/api/auth/demo').expect(404);

    await request(server).post('/api/auth/register').send({ email: DEMO_EMAIL, password: 'a password nobody uses' }).expect(201);
    expect((await request(server).get('/api/auth/demo').expect(200)).body).toEqual({ available: true });

    const { accessToken, user } = authResponseSchema.parse((await request(server).post('/api/auth/demo').expect(200)).body);
    expect(user.email).toBe(DEMO_EMAIL);
    const me = await request(server).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(me.body.email).toBe(DEMO_EMAIL);
  });

  it("refuses to delete or rename the demo account's documents, and still lets it add notes", async () => {
    const server = app.getHttpServer();
    const { accessToken } = authResponseSchema.parse((await request(server).post('/api/auth/demo').expect(200)).body);
    const auth = { Authorization: `Bearer ${accessToken}` };

    const pasted = await request(server).post('/api/documents/text').set(auth).send({ title: 'Demo notes', text: 'Mitochondria make ATP. '.repeat(20) }).expect(201);
    const doc = documentSchema.parse(pasted.body);

    const deleted = await request(server).delete(`/api/documents/${doc.id}`).set(auth).expect(403);
    expect(deleted.body.message).toContain('Create your own account');
    await request(server).patch(`/api/documents/${doc.id}`).set(auth).send({ title: 'Renamed' }).expect(403);
    await request(server).get(`/api/documents/${doc.id}`).set(auth).expect(200); // still there
  });
});
