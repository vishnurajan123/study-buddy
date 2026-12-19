import { REVIEW_GRADES, reviewQueueSchema, reviewResultSchema, type ReviewButton, type ReviewQueueDto, type ReviewResultDto } from 'core';
import { browserTimeZone } from '@/lib/time-zone';
import { api } from './api';

// Spaced review (/api/review, Phase 6). Plain async functions that throw on failure and check the
// response with the core schema, like every service.

// Today's cards: due ones, then new ones, then extra ones from weak topics. "Today" is the
// student's day, so the browser sends its time zone.
export async function getReviewQueue(): Promise<ReviewQueueDto> {
  const { data } = await api.get('/review/queue', { params: { tz: browserTimeZone() } });
  return reviewQueueSchema.parse(data);
}

// One grade for one card. The screen speaks in buttons (Forgot, Hard, Good, Easy); the API in SM-2
// grades (1, 3, 4, 5). The mapping lives in core, so client and server cannot disagree. The time
// zone lets the server tell a card due today from an extra one reviewed early.
export async function submitReview({ cardId, button }: { cardId: string; button: ReviewButton }): Promise<ReviewResultDto> {
  const { data } = await api.post(`/review/${cardId}`, { grade: REVIEW_GRADES[button] }, { params: { tz: browserTimeZone() } });
  return reviewResultSchema.parse(data);
}
