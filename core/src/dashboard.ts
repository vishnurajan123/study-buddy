import { z } from 'zod';
import { timeZoneSchema } from './review.ts';

// The Today page (FR-22): what to review, the streak, recent activity, mastery per topic, and
// practice quizzes waiting (FR-21).

// GET /dashboard?tz=Asia/Kolkata (UTC when left out): "today" is the student's day.
export const dashboardQuerySchema = z.object({ tz: timeZoneSchema.default('UTC') });
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A date like 2026-12-16');

export const topicProgressSchema = z.object({
  topicId: z.uuid(),
  name: z.string(),
  documentId: z.uuid(),
  documentTitle: z.string(),
  mastery: z.number().min(0).max(1),
  answerCount: z.number().int(), // 0 = not started: its mastery is only the starting 0.5
  weak: z.boolean(),
});
export type TopicProgressDto = z.infer<typeof topicProgressSchema>;

export const practiceQuizSummarySchema = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  topicNames: z.array(z.string()),
  questionCount: z.number().int(),
  answeredCount: z.number().int(),
});
export type PracticeQuizSummaryDto = z.infer<typeof practiceQuizSummarySchema>;

export const dashboardSchema = z.object({
  today: isoDay, // the student's date
  // The same counts as GET /review/queue: what "Start review" will show.
  review: z.object({ due: z.number().int(), new: z.number().int(), extra: z.number().int() }),
  // Days in a row with at least one review or quiz answer, ending today (or yesterday, when
  // nothing is done yet today: the streak is not lost until the day is over).
  streak: z.object({ days: z.number().int(), studiedToday: z.boolean() }),
  // The last 14 days, oldest first, today last: reviews and quiz answers per day.
  activity: z.array(z.object({ date: isoDay, reviews: z.number().int(), answers: z.number().int() })),
  topics: z.array(topicProgressSchema), // in document order
  practiceQuizzes: z.array(practiceQuizSummarySchema), // not finished yet, newest first
});
export type DashboardDto = z.infer<typeof dashboardSchema>;
