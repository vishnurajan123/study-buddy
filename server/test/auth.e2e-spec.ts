import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema } from 'core';
import { AppModule } from '../src/app.module.ts';
import { configureApp } from '../src/app.setup.ts';
import type { Database } from '../src/db/db.module.ts';
import { users } from '../src/db/schema.ts';

// End-to-end: the real app, the real local database, real HTTP requests (Supertest).
// Each run uses fresh random emails and deletes its users at the end.
describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  const createdEmails: string[] = [];
  const newEmail = () => {
    const email = `e2e-${randomUUID()}@example.com`;
    createdEmails.push(email);
    return email;
  };
  const password = 'correct horse battery';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    const db = app.get<Database>(getDrizzleToken());
    if (createdEmails.length) await db.delete(users).where(inArray(users.email, createdEmails));
    await app.close();
  });

  it('register -> login -> me', async () => {
    const email = newEmail();
    const server = app.getHttpServer();

    const registered = await request(server).post('/api/auth/register').send({ email, password }).expect(201);
    const reg = authResponseSchema.parse(registered.body); // response matches the shared schema
    expect(reg.user.email).toBe(email);
    expect(registered.body.user).not.toHaveProperty('passwordHash');

    const loggedIn = await request(server).post('/api/auth/login').send({ email, password }).expect(200);
    const { accessToken } = authResponseSchema.parse(loggedIn.body);

    const me = await request(server).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(me.body).toEqual(reg.user);
  });

  it('normalises the email (trim + lowercase)', async () => {
    const email = newEmail();
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: `  ${email.toUpperCase()} `, password })
      .expect(201);
    await request(app.getHttpServer()).post('/api/auth/login').send({ email, password }).expect(200);
  });

  it('rejects a duplicate email with 409', async () => {
    const email = newEmail();
    await request(app.getHttpServer()).post('/api/auth/register').send({ email, password }).expect(201);
    const res = await request(app.getHttpServer()).post('/api/auth/register').send({ email, password }).expect(409);
    expect(res.body).toMatchObject({ statusCode: 409, error: 'Conflict', message: 'Email is already registered' });
  });

  it('rejects a wrong password with 401', async () => {
    const email = newEmail();
    await request(app.getHttpServer()).post('/api/auth/register').send({ email, password }).expect(201);
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: 'not the password' })
      .expect(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('rejects an invalid body with 400 and a message per field', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'short' })
      .expect(400);
    expect(res.body.statusCode).toBe(400);
    expect(res.body.error).toBe('Bad Request');
    expect(Array.isArray(res.body.message)).toBe(true);
    expect(res.body.message).toHaveLength(2);
  });

  it('GET /api/auth/me without a token is 401', async () => {
    const res = await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
  });

  it('GET /api/auth/me with a bad token is 401', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', 'Bearer not.a.real.token').expect(401);
  });
});
