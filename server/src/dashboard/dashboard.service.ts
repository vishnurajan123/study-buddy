import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { DashboardDto, PracticeQuizSummaryDto, TopicProgressDto } from 'core';
import { Clock } from '../common/clock.ts';
import type { Database } from '../db/db.module.ts';
import { answers, documents, questions, quizzes, topics } from '../db/schema.ts';
import { isWeak } from '../review/mastery.ts';
import { ReviewService } from '../review/review.service.ts';
import { lastDays, streak } from './days.ts';

export const ACTIVITY_DAYS = 14;
// A streak is counted over at most this many days back (a year and a day): the query stays small.
const STREAK_LOOKBACK_DAYS = 366;

// GET /dashboard (FR-22): everything the Today page shows, in one request.
@Injectable()
export class DashboardService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly clock: Clock,
    private readonly review: ReviewService,
  ) {}

  async get(userId: string, timeZone: string): Promise<DashboardDto> {
    const now = this.clock.now();
    // The student's date today, from Postgres, which knows the time zone's rules.
    const { rows } = await this.db.execute<{ today: string }>(sql`select (${now.toISOString()}::timestamptz at time zone ${timeZone})::date::text as today`);
    const today = rows[0]!.today;

    const [queue, days, topicList, practice] = await Promise.all([
      this.review.queue(userId, timeZone),
      this.activeDays(userId, timeZone, now),
      this.topicProgress(userId),
      this.waitingPractice(userId),
    ]);
    const byDay = new Map(days.map((d) => [d.day, d]));
    return {
      today,
      review: { due: queue.dueCount, new: queue.newCount, extra: queue.extraCount },
      streak: streak(byDay.keys(), today),
      activity: lastDays(today, ACTIVITY_DAYS).map((date) => ({ date, reviews: byDay.get(date)?.reviews ?? 0, answers: byDay.get(date)?.answers ?? 0 })),
      topics: topicList,
      practiceQuizzes: practice,
    };
  }

  // Each local day with activity, and how many reviews and quiz answers it had.
  //   UNION ALL   - one list of events from two tables (ALL keeps duplicates: every event counts)
  //   AT TIME ZONE ... ::date - the student's calendar date of each event
  //   GROUP BY day - one row per date, with sums
  // Both tables have an index on (user_id, time): the WHERE finds this user's recent rows directly.
  private async activeDays(userId: string, timeZone: string, now: Date): Promise<{ day: string; reviews: number; answers: number }[]> {
    const since = new Date(now.getTime() - STREAK_LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { rows } = await this.db.execute<{ day: string; reviews: string; answers: string }>(sql`
      select day::text as day, sum(is_review)::int as reviews, sum(is_answer)::int as answers
      from (
        select (reviewed_at at time zone ${timeZone})::date as day, 1 as is_review, 0 as is_answer
          from reviews where user_id = ${userId} and reviewed_at >= ${since}::timestamptz
        union all
        select (answered_at at time zone ${timeZone})::date, 0, 1
          from answers where user_id = ${userId} and answered_at >= ${since}::timestamptz
      ) events
      group by day
    `);
    return rows.map((r) => ({ day: r.day, reviews: Number(r.reviews), answers: Number(r.answers) }));
  }

  // Mastery per topic (FR-20), for the user's ready documents, in document order.
  private async topicProgress(userId: string): Promise<TopicProgressDto[]> {
    const rows = await this.db
      .select({
        topicId: topics.id,
        name: topics.name,
        documentId: documents.id,
        documentTitle: documents.title,
        mastery: topics.mastery,
        answerCount: topics.answerCount,
      })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .where(and(eq(documents.userId, userId), eq(documents.status, 'ready')))
      .orderBy(asc(documents.createdAt), asc(topics.position));
    return rows.map((r) => ({ ...r, weak: isWeak(r.mastery, r.answerCount) }));
  }

  // Practice quizzes not finished yet (FR-21), newest first. HAVING filters groups after GROUP BY:
  // WHERE cannot say "fewer answers than questions", because those counts only exist per group.
  private async waitingPractice(userId: string): Promise<PracticeQuizSummaryDto[]> {
    const rows = await this.db
      .select({ id: quizzes.id, createdAt: quizzes.createdAt, questionCount: count(questions.id), answeredCount: count(answers.id) })
      .from(quizzes)
      .innerJoin(questions, eq(questions.quizId, quizzes.id))
      .leftJoin(answers, eq(answers.questionId, questions.id))
      .where(and(eq(quizzes.userId, userId), eq(quizzes.kind, 'practice')))
      .groupBy(quizzes.id)
      .having(lt(count(answers.id), count(questions.id)))
      .orderBy(desc(quizzes.createdAt));
    if (rows.length === 0) return [];
    const names = await this.db
      .selectDistinct({ quizId: questions.quizId, name: topics.name })
      .from(questions)
      .innerJoin(topics, eq(topics.id, questions.topicId))
      .where(inArray(questions.quizId, rows.map((r) => r.id)));
    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      topicNames: names.filter((n) => n.quizId === r.id).map((n) => n.name),
    }));
  }
}
