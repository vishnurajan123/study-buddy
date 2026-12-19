// SM-2: when should a flashcard come back? (FR-19, SRS 8.5)
//
// Spaced repetition: you forget a fact along a curve, and each time you recall it just before it is
// gone, the next forgetting takes longer. So a card you remember comes back after 1 day, then 6,
// then each interval times the card's "ease factor" (EF): 1, 6, 15, 38 days for a card graded Good
// every time. A card you forget starts again at 1 day. SM-2 comes from SuperMemo (1987); Anki
// started from it.
//
// The student grades each recall from 0 to 5 (the review screen's buttons map to 1, 3, 4 and 5).
// The EF starts at 2.5 and moves with every grade, never below 1.3: easy answers make the card's
// intervals grow faster, hard ones slower.
//
// One choice: SuperMemo's own description changes the EF only for grades of 3 or more; the SRS says
// "after every review". We follow the SRS, so a forgotten card also loses ease and comes back more
// often afterwards, which is what the checkpoint expects.
//
// A pure function: no database, no clock. The caller saves the result and works out the due date.

export type Sm2State = {
  easeFactor: number;
  intervalDays: number; // days until the card is due again
  repetitions: number; // recalls in a row since the last time it was forgotten
};

export const START_EASE = 2.5;
export const MIN_EASE = 1.3;
export const REMEMBERED_GRADE = 3; // 3, 4, 5 = remembered; 0, 1, 2 = forgotten

// A card that has never been reviewed.
export const NEW_CARD: Sm2State = { easeFactor: START_EASE, intervalDays: 0, repetitions: 0 };

export function isGrade(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 5;
}

export function sm2(state: Sm2State, grade: number): Sm2State {
  if (!isGrade(grade)) throw new RangeError(`An SM-2 grade is a whole number from 0 to 5, not ${grade}`);

  // EF' = max(1.3, EF + 0.1 - (5 - q) * (0.08 + 0.02 * (5 - q))): +0.1 for a 5, 0 for a 4,
  // -0.14 for a 3, -0.54 for a 1. Rounded to 2 decimals so it stays readable in the database.
  const miss = 5 - grade;
  const easeFactor = Math.max(MIN_EASE, Math.round((state.easeFactor + 0.1 - miss * (0.08 + 0.02 * miss)) * 100) / 100);

  if (grade < REMEMBERED_GRADE) return { easeFactor, intervalDays: 1, repetitions: 0 };

  const repetitions = state.repetitions + 1;
  // The interval grows with the EF the card had before this review (as in SM-2): the grade decides
  // how fast the *next* intervals grow.
  const intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(state.intervalDays * state.easeFactor);
  return { easeFactor, intervalDays, repetitions };
}

// When the card is due: whole days after the review.
export function dueAfter(reviewedAt: Date, intervalDays: number): Date {
  return new Date(reviewedAt.getTime() + intervalDays * 24 * 60 * 60 * 1000);
}

export type Scheduled = Sm2State & { dueAt: Date };

// What one grade does to a card's schedule, including cards reviewed before they are due.
//
// SM-2 assumes each review happens on the due day. Extra practice for weak topics (FR-21) breaks
// that: it shows cards days or weeks early. Fed to sm2() as if on time, an early "Easy" multiplies
// the interval again and again: the step 7 checkpoint saw 6 -> 16 -> 45 days in 4 days, so the
// more a student practised a weak topic, the longer its cards disappeared.
// So, for a card not due until after today (`todayEnd`, the end of the student's day):
//   remembered (grade 3+) - the schedule stays as it was; recalling a card early says little
//                           about recalling it on the due day. The review still counts for mastery.
//   forgotten (below 3)   - SM-2 as usual: back tomorrow. Forgetting is news at any time.
// Anki does the same for cards studied ahead in a filtered deck (it keeps their due date).
export function schedule(current: Scheduled | undefined, grade: number, now: Date, todayEnd: Date): Scheduled & { early: boolean } {
  if (current && current.dueAt >= todayEnd && grade >= REMEMBERED_GRADE) {
    const { easeFactor, intervalDays, repetitions, dueAt } = current;
    return { easeFactor, intervalDays, repetitions, dueAt, early: true };
  }
  const next = sm2(current ?? NEW_CARD, grade);
  return { ...next, dueAt: dueAfter(now, next.intervalDays), early: false };
}
