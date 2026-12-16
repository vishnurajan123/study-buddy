import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, cardSchema, dashboardSchema, type DashboardDto } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { documents, questions, quizzes, topics, users } from '../src/db/schema.ts';
import { clockOf, createTestApp } from './create-app.ts';

// The Today page's data (FR-22): review counts, streak, 14 days of activity, mastery per topic,
// practice quizzes waiting. The clock is moved a day at a time.
describe('Dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const email = `e2e-${randomUUID()}@example.com`;
  let userId = '';
  let token = '';
  const api = () => ({
    get: (url: string) => request(app.getHttpServer()).get(`/api${url}`).set('Authorization', `Bearer ${token}`),
    post: (url: string, body?: object) => request(app.getHttpServer()).post(`/api${url}`).set('Authorization', `Bearer ${token}`).send(body),
  });
  const dashboard = async (tz = 'UTC'): Promise<DashboardDto> => dashboardSchema.parse((await api().get(`/dashboard?tz=${tz}`).expect(200)).body);
  // The student's date by the app's clock, worked out by Intl (en-CA writes dates as YYYY-MM-DD).
  const localToday = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(clockOf(app).now());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    const res = await request(app.getHttpServer()).post('/api/auth/register').send({ email, password: 'correct horse battery' }).expect(201);
    const auth = authResponseSchema.parse(res.body);
    token = auth.accessToken;
    userId = auth.user.id;
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.email, email));
    await app.close();
  });

  it('starts empty: no reviews, no streak, 14 quiet days ending today', async () => {
    const d = await dashboard();
    expect(d).toMatchObject({ today: localToday('UTC'), review: { due: 0, new: 0, extra: 0 }, streak: { days: 0, studiedToday: false }, topics: [], practiceQuizzes: [] });
    expect(d.activity).toHaveLength(14);
    expect(d.activity.at(-1)).toEqual({ date: d.today, reviews: 0, answers: 0 });
    expect(d.activity.every((a) => a.reviews === 0 && a.answers === 0)).toBe(true);
  });

  it('uses the student\'s date: UTC+14 and UTC-11 are on different days', async () => {
    const [east, west] = await Promise.all([dashboard('Pacific/Kiritimati'), dashboard('Pacific/Pago_Pago')]);
    expect(east.today).toBe(localToday('Pacific/Kiritimati'));
    expect(west.today).toBe(localToday('Pacific/Pago_Pago'));
    expect(east.today).not.toBe(west.today); // 25 hours apart: never the same date
    await api().get('/dashboard?tz=Not/AZone').expect(400);
    // Chrome and Edge call India "Asia/Calcutta" (CLDR); Postgres only knows "Asia/Kolkata".
    expect((await dashboard('Asia/Calcutta')).today).toBe((await dashboard('Asia/Kolkata')).today);
    // Intl accepts "US/Eastern", Postgres (Debian's tzdata without tzdata-legacy) does not: 400, not 500.
    await api().get('/dashboard?tz=US/Eastern').expect(400);
    await request(app.getHttpServer()).get('/api/dashboard').expect(401);
  });

  it('counts the queue, the streak and the activity as the days go by (FR-22)', async () => {
    const [doc] = await db.insert(documents).values({ userId, title: 'notes.txt', source: 'txt', filePath: `none/${randomUUID()}.txt`, status: 'ready' }).returning();
    const [topic] = await db.insert(topics).values({ documentId: doc!.id, position: 0, name: 'Glycolysis', summary: 'Splitting glucose.' }).returning();
    const cardIds: string[] = [];
    for (const n of [1, 2]) cardIds.push(cardSchema.parse((await api().post('/cards', { topicId: topic!.id, front: `Q${n}?`, back: 'A.' }).expect(201)).body).id);

    expect((await dashboard()).review).toEqual({ due: 0, new: 2, extra: 0 });
    await api().post(`/review/${cardIds[0]}`, { grade: 4 }).expect(201);
    let d = await dashboard();
    expect(d.review).toEqual({ due: 0, new: 1, extra: 0 });
    expect(d.streak).toEqual({ days: 1, studiedToday: true });
    expect(d.activity.at(-1)).toEqual({ date: d.today, reviews: 1, answers: 0 });
    expect(d.topics).toEqual([{ topicId: topic!.id, name: 'Glycolysis', documentId: doc!.id, documentTitle: 'notes.txt', mastery: 0.65, answerCount: 1, weak: false }]);

    // Next day: yesterday's card is due; the streak holds until today is over.
    clockOf(app).travel(1);
    d = await dashboard();
    expect(d.review.due).toBe(1);
    expect(d.streak).toEqual({ days: 1, studiedToday: false });
    expect(d.activity.at(-2)!.reviews).toBe(1); // yesterday
    await api().post(`/review/${cardIds[0]}`, { grade: 4 }).expect(201);
    expect((await dashboard()).streak).toEqual({ days: 2, studiedToday: true });

    // A day missed: the streak is gone.
    clockOf(app).travel(2);
    expect((await dashboard()).streak).toEqual({ days: 0, studiedToday: false });
  });

  it('lists practice quizzes until every question is answered, and counts answers as activity (FR-21)', async () => {
    const [doc] = await db.insert(documents).values({ userId, title: 'bio.txt', source: 'txt', filePath: `none/${randomUUID()}.txt`, status: 'ready' }).returning();
    const [topic] = await db.insert(topics).values({ documentId: doc!.id, position: 0, name: 'Osmosis', summary: 'Water moving.' }).returning();
    const [quiz] = await db.insert(quizzes).values({ userId, kind: 'practice', createdAt: clockOf(app).now() }).returning();
    const question = (position: number) => ({ quizId: quiz!.id, topicId: topic!.id, position, type: 'true_false' as const, prompt: `Statement ${position}.`, options: ['True', 'False'], correctIndex: 0, explanation: 'Your notes say so.', sourcePage: 1, difficulty: 'easy' as const });
    const [q0, q1] = await db.insert(questions).values([question(0), question(1)]).returning();

    let d = await dashboard();
    expect(d.practiceQuizzes).toEqual([{ id: quiz!.id, createdAt: expect.any(String), topicNames: ['Osmosis'], questionCount: 2, answeredCount: 0 }]);
    await api().post(`/quizzes/${quiz!.id}/answers`, { questionId: q0!.id, chosenIndex: 0 }).expect(201);
    d = await dashboard();
    expect(d.practiceQuizzes[0]!.answeredCount).toBe(1);
    expect(d.activity.at(-1)!.answers).toBe(1);
    await api().post(`/quizzes/${quiz!.id}/answers`, { questionId: q1!.id, chosenIndex: 1 }).expect(201);
    expect((await dashboard()).practiceQuizzes).toEqual([]); // finished
  });
});
