import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { authResponseSchema, cardSchema, reviewQueueSchema, reviewResultSchema, type ReviewQueueDto } from 'core';
import type { Database } from '../src/db/db.module.ts';
import { cardReviews, documents, reviews, topics, users } from '../src/db/schema.ts';
import { dayBounds } from '../src/review/day.ts';
import { NEW_CARDS_PER_DAY } from '../src/review/review.service.ts';
import { clockOf, createTestApp } from './create-app.ts';

// Spaced review (FR-19 to FR-21): the queue, grading, mastery. The app's clock is moved forward
// with clockOf(app).travel(days): it moves for every test in this file, so each test makes its
// own topic and only looks at that topic's cards.
describe('Review (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const emails = [`e2e-${randomUUID()}@example.com`, `e2e-${randomUUID()}@example.com`];
  const userIds: string[] = [];
  const tokens: string[] = [];
  const api = (token = tokens[0]!) => ({
    get: (url: string) => request(app.getHttpServer()).get(`/api${url}`).set('Authorization', `Bearer ${token}`),
    post: (url: string, body?: object) => request(app.getHttpServer()).post(`/api${url}`).set('Authorization', `Bearer ${token}`).send(body),
  });

  // A ready document with one topic, straight into the database (no upload, no model), and n cards
  // added through the API like a student would.
  const topicWithCards = async (n: number, userIndex = 0): Promise<{ topicId: string; cardIds: string[] }> => {
    const [doc] = await db
      .insert(documents)
      .values({ userId: userIds[userIndex]!, title: 'notes.txt', source: 'txt', filePath: `none/${randomUUID()}.txt`, status: 'ready' })
      .returning();
    const [topic] = await db.insert(topics).values({ documentId: doc!.id, position: 0, name: 'Glycolysis', summary: 'Splitting glucose.' }).returning();
    const cardIds: string[] = [];
    for (let i = 0; i < n; i++) {
      const res = await api(tokens[userIndex]).post('/cards', { topicId: topic!.id, front: `Question ${i}?`, back: `Answer ${i}.` }).expect(201);
      cardIds.push(cardSchema.parse(res.body).id);
    }
    return { topicId: topic!.id, cardIds };
  };

  const queue = async (tz = 'UTC', token?: string): Promise<ReviewQueueDto> => reviewQueueSchema.parse((await api(token).get(`/review/queue?tz=${tz}`).expect(200)).body);
  const grade = async (cardId: string, value: number) => reviewResultSchema.parse((await api().post(`/review/${cardId}`, { grade: value }).expect(201)).body);
  const reasonsOf = (q: ReviewQueueDto, ids: string[]) => q.cards.filter((c) => ids.includes(c.id)).map((c) => c.reason);

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Database>(getDrizzleToken());
    for (const email of emails) {
      const res = await request(app.getHttpServer()).post('/api/auth/register').send({ email, password: 'correct horse battery' }).expect(201);
      const auth = authResponseSchema.parse(res.body);
      tokens.push(auth.accessToken);
      userIds.push(auth.user.id);
    }
  });

  afterAll(async () => {
    await db.delete(users).where(inArray(users.email, emails)); // cascades to everything else
    await app.close();
  });

  it('works out the student\'s day in their time zone, summer time included', async () => {
    const at = (iso: string, tz: string) => dayBounds(db, new Date(iso), tz).then((b) => [b.start.toISOString(), b.end.toISOString()]);
    // 20:00 UTC is already 01:30 the next morning in India (UTC+5:30).
    expect(await at('2026-12-16T20:00:00Z', 'Asia/Kolkata')).toEqual(['2026-12-16T18:30:00.000Z', '2026-12-17T18:30:00.000Z']);
    expect(await at('2026-12-16T20:00:00Z', 'UTC')).toEqual(['2026-12-16T00:00:00.000Z', '2026-12-17T00:00:00.000Z']);
    // The UK moves its clocks forward on 29 March 2026: that day has 23 hours.
    expect(await at('2026-03-29T12:00:00Z', 'Europe/London')).toEqual(['2026-03-29T00:00:00.000Z', '2026-03-29T23:00:00.000Z']);
  });

  it('starts with new cards in order, leaves out reported ones and other users\' cards (FR-19, NFR-9)', async () => {
    const { cardIds } = await topicWithCards(3);
    await api().post(`/cards/${cardIds[1]}/report`).expect(200);
    const other = await topicWithCards(2, 1);

    const q = await queue();
    expect(q.cards.filter((c) => cardIds.includes(c.id)).map((c) => [c.id, c.reason])).toEqual([
      [cardIds[0], 'new'],
      [cardIds[2], 'new'],
    ]);
    expect(q.cards[0]).toMatchObject({ topicName: 'Glycolysis', documentTitle: 'notes.txt', front: expect.any(String), back: expect.any(String) });
    expect(q.cards.some((c) => other.cardIds.includes(c.id))).toBe(false);
  });

  it('schedules with SM-2: Good -> 1 day, then 6; the card leaves today\'s queue and comes back when due (FR-19)', async () => {
    const { topicId, cardIds } = await topicWithCards(1);
    const [card] = cardIds as [string];
    const first = await grade(card, 4);
    expect(first).toMatchObject({ cardId: card, grade: 4, intervalDays: 1, topic: { topicId, mastery: 0.65, answerCount: 1, weak: false } });
    expect(reasonsOf(await queue(), cardIds)).toEqual([]); // due tomorrow, so not today

    clockOf(app).travel(1);
    expect(reasonsOf(await queue(), cardIds)).toEqual(['due']);
    const second = await grade(card, 4);
    expect(second.intervalDays).toBe(6);
    // Reviewed one day after the first due date was set, so due 6 days after it (in hours: the
    // real milliseconds between the two requests are rounded away).
    expect(Math.round((new Date(second.dueAt).getTime() - new Date(first.dueAt).getTime()) / 3_600_000)).toBe(6 * 24);
    expect(await db.select({ n: reviews.id }).from(reviews).where(eq(reviews.cardId, card))).toHaveLength(2); // the history
  });

  it('starts a forgotten card again at 1 day, lowers its ease, and pulls the topic\'s mastery down (FR-20)', async () => {
    const { cardIds } = await topicWithCards(1);
    const [card] = cardIds as [string];
    await grade(card, 4);
    clockOf(app).travel(1);
    await grade(card, 4); // 6 days now
    const forgot = await grade(card, 1);
    expect(forgot).toMatchObject({ intervalDays: 1, topic: { mastery: 0.5285, answerCount: 3, weak: true } }); // 0.65 -> 0.755 -> 0.5285
    const [state] = await db.select().from(cardReviews).where(eq(cardReviews.cardId, card));
    expect(state).toMatchObject({ easeFactor: 1.96, repetitions: 0, intervalDays: 1, lastGrade: 1 });
  });

  it('gives at most 20 new cards a day; the rest come on the next day', async () => {
    const { cardIds } = await topicWithCards(NEW_CARDS_PER_DAY + 3);
    const first = await queue();
    const newIds = first.cards.filter((c) => c.reason === 'new').map((c) => c.id);
    expect(newIds.length).toBeLessThanOrEqual(NEW_CARDS_PER_DAY);
    // Review every new card offered today (they may include other tests' cards: same user).
    for (const id of newIds) await grade(id, 5);
    expect((await queue()).newCount).toBe(0); // today's 20 are used up

    clockOf(app).travel(1);
    expect(reasonsOf(await queue(), cardIds).filter((r) => r === 'new').length).toBeGreaterThan(0);
  });

  it('adds extra cards from a weak topic, more the weaker it is, and not the ones reviewed today (FR-21)', async () => {
    const weak = await topicWithCards(10);
    const strong = await topicWithCards(3);
    const now = clockOf(app).now();
    const days = (n: number) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);
    // Every card reviewed 3 days ago and due in 10: nothing is due or new for these two topics.
    for (const id of [...weak.cardIds, ...strong.cardIds]) {
      await db.insert(cardReviews).values({ cardId: id, userId: userIds[0]!, easeFactor: 2.5, intervalDays: 13, repetitions: 3, dueAt: days(10), lastGrade: 4, lastReviewedAt: days(-3) });
    }
    await db.update(topics).set({ mastery: 0.3, answerCount: 5 }).where(eq(topics.id, weak.topicId)); // weak: 10 * 0.7 = 7 extra
    await db.update(topics).set({ mastery: 0.9, answerCount: 5 }).where(eq(topics.id, strong.topicId));

    const q = await queue();
    expect(reasonsOf(q, weak.cardIds)).toEqual(Array(7).fill('extra'));
    expect(reasonsOf(q, strong.cardIds)).toEqual([]);

    // One extra card reviewed: it is not offered again today.
    const reviewed = q.cards.find((c) => c.reason === 'extra' && weak.cardIds.includes(c.id))!.id;
    await grade(reviewed, 4);
    expect((await queue()).cards.some((c) => c.id === reviewed)).toBe(false);
  });

  it('keeps the schedule of a card remembered before it is due; one forgotten early starts again', async () => {
    const { cardIds } = await topicWithCards(2);
    const [kept, lost] = cardIds as [string, string];
    const now = clockOf(app).now();
    const dueAt = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
    for (const id of cardIds) {
      await db.insert(cardReviews).values({ cardId: id, userId: userIds[0]!, easeFactor: 2.5, intervalDays: 13, repetitions: 3, dueAt, lastGrade: 4, lastReviewedAt: now });
    }

    // Easy, 10 days early: SM-2 alone would say 13 * 2.5 = 33 days. The checkpoint saw 6 -> 16 -> 45.
    expect(await grade(kept, 5)).toMatchObject({ early: true, intervalDays: 13, dueAt: dueAt.toISOString() });
    const [state] = await db.select().from(cardReviews).where(eq(cardReviews.cardId, kept));
    expect(state).toMatchObject({ easeFactor: 2.5, intervalDays: 13, repetitions: 3, dueAt, lastGrade: 5 });

    expect(await grade(lost, 1)).toMatchObject({ early: false, intervalDays: 1 });
  });

  it('keeps both grades when the same card is graded twice at once (no lost update)', async () => {
    const { topicId, cardIds } = await topicWithCards(1);
    const [card] = cardIds as [string];
    // Forgot twice: the second sees the first's ease (2.5 -> 1.96 -> 1.42). A lost update leaves 1.96.
    // (Good twice would not show it: the second Good is an early review and keeps the schedule.)
    await Promise.all([grade(card, 1), grade(card, 1)]);
    const [state] = await db.select().from(cardReviews).where(eq(cardReviews.cardId, card));
    expect(state).toMatchObject({ easeFactor: 1.42, repetitions: 0, intervalDays: 1 });
    const [topic] = await db.select({ answerCount: topics.answerCount }).from(topics).where(eq(topics.id, topicId));
    expect(topic!.answerCount).toBe(2); // both answers moved the mastery
  });

  it('refuses bad grades, unknown time zones and other users\' cards', async () => {
    const { cardIds } = await topicWithCards(1);
    for (const bad of [6, -1, 2.5, 'good']) await api().post(`/review/${cardIds[0]}`, { grade: bad }).expect(400);
    await api().get('/review/queue?tz=Mars/Olympus').expect(400);
    await api().get('/review/queue?tz=US/Eastern').expect(400); // Intl knows it, Postgres does not
    await queue('Asia/Calcutta'); // the name Chrome sends for India: renamed to Asia/Kolkata, 200
    await api().post(`/review/${cardIds[0]}?tz=US/Eastern`, { grade: 4 }).expect(400); // grading needs the zone too
    await api(tokens[1]).post(`/review/${cardIds[0]}`, { grade: 4 }).expect(404);
    await api().post(`/review/${randomUUID()}`, { grade: 4 }).expect(404);
    await api().post('/review/not-a-uuid', { grade: 4 }).expect(400);
  });
});
