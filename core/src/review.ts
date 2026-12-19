import { z } from 'zod';

// Spaced review (Phase 6, FR-19 to FR-21).

// The review screen's buttons (Figma "Review session") and the SM-2 grade each one sends. SM-2
// grades go from 0 to 5; 3 or more means "remembered" (server src/review/sm2.ts).
export const REVIEW_GRADES = { forgot: 1, hard: 3, good: 4, easy: 5 } as const;
export type ReviewButton = keyof typeof REVIEW_GRADES;

export const gradeSchema = z.number().int('A grade is a whole number').min(0, 'Grades go from 0 to 5').max(5, 'Grades go from 0 to 5');

// POST /review/:cardId
export const submitReviewSchema = z.object({ grade: gradeSchema });
export type SubmitReviewInput = z.infer<typeof submitReviewSchema>;

// The student's time zone, an IANA name such as "Asia/Kolkata" (the browser knows it:
// Intl.DateTimeFormat().resolvedOptions().timeZone). "Today" starts at the student's midnight,
// not the server's: the server runs in UTC, where an Indian day would end at 5:30 in the morning.
// Checked with Intl, which refuses names it does not know.
export const timeZoneSchema = z.string().refine((name) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}, 'Unknown time zone').transform((name) => TIME_ZONE_RENAMES[name] ?? name);

// Chromium browsers (Chrome, Edge) report some zones by their CLDR names, older than the current
// IANA names: India is "Asia/Calcutta", not "Asia/Kolkata". Postgres (Debian's time zone data) only
// knows the current names, so the schema renames them. The list was made on 2026-12-16 by comparing
// Intl.supportedValuesOf('timeZone') in Node 24 (the same engine as Chrome) with Postgres's
// pg_timezone_names: these are all 18 names that differ.
export const TIME_ZONE_RENAMES: Readonly<Record<string, string>> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
};

// GET /review/queue?tz=Asia/Kolkata (UTC when left out)
export const reviewQueueQuerySchema = z.object({ tz: timeZoneSchema.default('UTC') });
export type ReviewQueueQuery = z.infer<typeof reviewQueueQuerySchema>;

// POST /review/:cardId?tz=Asia/Kolkata : the time zone says whether the card was due today or
// reviewed early (extra practice), which decides if the grade moves its schedule.
export const submitReviewQuerySchema = reviewQueueQuerySchema;
export type SubmitReviewQuery = ReviewQueueQuery;

// Why a card is in today's queue: due by SM-2, never reviewed, or extra practice for a weak topic.
export const reviewReasonSchema = z.enum(['due', 'new', 'extra']);
export type ReviewReason = z.infer<typeof reviewReasonSchema>;

export const reviewCardSchema = z.object({
  id: z.uuid(),
  topicId: z.uuid(),
  topicName: z.string(),
  documentTitle: z.string(),
  chunkId: z.uuid().nullable(),
  front: z.string(),
  back: z.string(),
  sourcePage: z.number().int().nullable(),
  reason: reviewReasonSchema,
});
export type ReviewCardDto = z.infer<typeof reviewCardSchema>;

// GET /review/queue: due cards first, then new ones, then extra ones.
export const reviewQueueSchema = z.object({
  cards: z.array(reviewCardSchema),
  dueCount: z.number().int(),
  newCount: z.number().int(),
  extraCount: z.number().int(),
});
export type ReviewQueueDto = z.infer<typeof reviewQueueSchema>;

// A topic's mastery (FR-20): 0 to 1, how many answers moved it, and whether it counts as weak.
export const topicMasterySchema = z.object({
  topicId: z.uuid(),
  mastery: z.number().min(0).max(1),
  answerCount: z.number().int(),
  weak: z.boolean(),
});
export type TopicMasteryDto = z.infer<typeof topicMasterySchema>;

// The answer to POST /review/:cardId: when the card comes back, and the topic's new mastery.
export const reviewResultSchema = z.object({
  cardId: z.uuid(),
  grade: gradeSchema,
  intervalDays: z.number().int(),
  dueAt: z.string(), // ISO date string
  // Remembered before it was due (an extra card): the schedule stayed as it was.
  early: z.boolean(),
  topic: topicMasterySchema,
});
export type ReviewResultDto = z.infer<typeof reviewResultSchema>;
