import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, gte, isNull, lt, notInArray, or, sql, type SQL } from 'drizzle-orm';
import type { ReviewCardDto, ReviewQueueDto, ReviewReason, ReviewResultDto } from 'core';
import { Clock } from '../common/clock.ts';
import type { Database } from '../db/db.module.ts';
import { PracticeQueue } from '../quizzes/practice.queue.ts';
import { cardReviews, cards, documents, reviews, topics } from '../db/schema.ts';
import { dayBounds } from './day.ts';
import { ANSWERS_BEFORE_WEAK, WEAK_BELOW } from './mastery.ts';
import { REMEMBERED_GRADE, schedule } from './sm2.ts';
import { recordAnswer } from './topic-mastery.ts';

// New cards a day: each one adds reviews on the following days (1, 6, 15... days later), so a
// student who adds 200 cards is not handed 200 at once. Anki's default is 20 too.
export const NEW_CARDS_PER_DAY = 20;
// Extra cards for a weak topic (FR-21): 10 * (1 - mastery), so a topic at 0.2 gets 8, at 0.5 gets 5.
export const EXTRA_CARDS_PER_WEAK_TOPIC = 10;
const DUE_MAX = 200; // a student back after a month off sees the oldest 200 first

// Spaced review (FR-19, FR-20, FR-21): what to review today, and what a grade changes.
@Injectable()
export class ReviewService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly clock: Clock,
    private readonly practice: PracticeQueue,
  ) {}

  // Today's queue, in three parts, in this order:
  //   due   - reviewed before, and SM-2 says today (due before the end of the student's day)
  //   new   - never reviewed, up to NEW_CARDS_PER_DAY a day, in the order of the notes
  //   extra - more cards from weak topics, weakest topic first (FR-21)
  // Reported cards are left out: the student said they are wrong (FR-16).
  async queue(userId: string, timeZone: string): Promise<ReviewQueueDto> {
    const now = this.clock.now();
    const today = await dayBounds(this.db, now, timeZone);

    // card_reviews.user_id repeats the owner check on purpose: it lets Postgres use the
    // (user_id, due_at) index to find the due rows (step 4 looks at this with EXPLAIN).
    const due = await this.cardsWhere(userId, and(eq(cardReviews.userId, userId), lt(cardReviews.dueAt, today.end)), [asc(cardReviews.dueAt)], DUE_MAX);

    const newLeft = Math.max(0, NEW_CARDS_PER_DAY - (await this.newCardsStarted(userId, today.start)));
    const fresh = newLeft
      ? await this.cardsWhere(userId, isNull(cardReviews.cardId), [asc(documents.createdAt), asc(topics.position), asc(cards.createdAt)], newLeft)
      : [];

    const taken = new Set([...due, ...fresh].map((c) => c.id));
    const extra: QueueRow[] = [];
    for (const topic of await this.weakTopics(userId)) {
      const want = Math.ceil(EXTRA_CARDS_PER_WEAK_TOPIC * (1 - topic.mastery));
      const rows = await this.cardsWhere(
        userId,
        and(
          eq(cards.topicId, topic.id),
          // Not one already reviewed today: otherwise the same extra cards would come back every
          // time the queue is opened, without end.
          or(isNull(cardReviews.cardId), lt(cardReviews.lastReviewedAt, today.start)),
          taken.size ? notInArray(cards.id, [...taken]) : undefined,
        ),
        // The ones due soonest first (they are the closest to being forgotten), new ones last.
        [sql`${cardReviews.dueAt} asc nulls last`, asc(cards.createdAt)],
        want,
      );
      for (const row of rows) taken.add(row.id);
      extra.push(...rows);
    }

    const tag = (reason: ReviewReason) => (row: QueueRow): ReviewCardDto => ({ ...row, reason });
    return {
      cards: [...due.map(tag('due')), ...fresh.map(tag('new')), ...extra.map(tag('extra'))],
      dueCount: due.length,
      newCount: fresh.length,
      extraCount: extra.length,
    };
  }

  // A grade from 0 to 5 for one card (FR-19): the card's next interval (SM-2), a line in the review
  // history, and the topic's mastery (FR-20), all in one transaction. The time zone says where the
  // student's today ends: a card not due by then was reviewed early (sm2.ts `schedule`).
  async review(userId: string, cardId: string, grade: number, timeZone: string): Promise<ReviewResultDto> {
    const now = this.clock.now();
    const today = await dayBounds(this.db, now, timeZone);
    const result = await this.db.transaction(async (tx) => {
      // The card, if it is the user's. FOR UPDATE OF cards locks just the card row: a second grade
      // for the same card (a double click, another tab) waits and then builds on this one.
      const [card] = await tx
        .select({ id: cards.id, topicId: cards.topicId })
        .from(cards)
        .innerJoin(topics, eq(topics.id, cards.topicId))
        .innerJoin(documents, eq(documents.id, topics.documentId))
        .where(and(eq(cards.id, cardId), eq(documents.userId, userId)))
        .for('update', { of: cards });
      if (!card) throw new NotFoundException('Card not found');

      const [state] = await tx.select().from(cardReviews).where(eq(cardReviews.cardId, cardId));
      const { early, ...next } = schedule(state, grade, now, today.end);
      // lastReviewedAt moves even for an early review: the queue's "not reviewed today" needs it.
      const values = { ...next, lastGrade: grade, lastReviewedAt: now };
      // Insert the first time, update after that: one statement either way ("upsert").
      await tx
        .insert(cardReviews)
        .values({ cardId, userId, ...values })
        .onConflictDoUpdate({ target: cardReviews.cardId, set: values });
      await tx.insert(reviews).values({ cardId, userId, grade, reviewedAt: now });
      const topic = await recordAnswer(tx, card.topicId, grade >= REMEMBERED_GRADE);

      return { cardId, grade, intervalDays: next.intervalDays, dueAt: next.dueAt.toISOString(), early, topic };
    });
    // FR-21, after the commit: a weak topic gets a practice quiz (the worker decides if one is due).
    if (result.topic.weak) await this.practice.request(result.topic.topicId);
    return result;
  }

  // The user's cards (not reported) that match `where`, with their topic and document.
  private cardsWhere(userId: string, where: SQL | undefined, orderBy: SQL[], limit: number): Promise<QueueRow[]> {
    return this.db
      .select({
        id: cards.id,
        topicId: cards.topicId,
        topicName: topics.name,
        documentTitle: documents.title,
        chunkId: cards.chunkId,
        front: cards.front,
        back: cards.back,
        sourcePage: cards.sourcePage,
      })
      .from(cards)
      .innerJoin(topics, eq(topics.id, cards.topicId))
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .leftJoin(cardReviews, eq(cardReviews.cardId, cards.id))
      .where(and(eq(documents.userId, userId), eq(cards.reported, false), where))
      .orderBy(...orderBy)
      .limit(limit);
  }

  // How many cards had their very first review today: they count against today's new cards.
  private async newCardsStarted(userId: string, todayStart: Date): Promise<number> {
    const firsts = this.db
      .select({ cardId: reviews.cardId, first: sql<Date>`min(${reviews.reviewedAt})`.as('first') })
      .from(reviews)
      .where(eq(reviews.userId, userId))
      .groupBy(reviews.cardId)
      .as('firsts');
    return this.db.$count(firsts, gte(firsts.first, todayStart));
  }

  // FR-21: the user's weak topics (below 0.6 after enough answers), weakest first.
  private weakTopics(userId: string): Promise<{ id: string; mastery: number }[]> {
    return this.db
      .select({ id: topics.id, mastery: topics.mastery })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .where(and(eq(documents.userId, userId), lt(topics.mastery, WEAK_BELOW), gte(topics.answerCount, ANSWERS_BEFORE_WEAK)))
      .orderBy(asc(topics.mastery));
  }
}

type QueueRow = Omit<ReviewCardDto, 'reason'>;
