import { dueAfter, MIN_EASE, NEW_CARD, schedule, sm2, type Scheduled, type Sm2State } from './sm2.ts';

// Grades in a row, from a new card.
const run = (...grades: number[]): Sm2State => grades.reduce(sm2, NEW_CARD);

describe('sm2', () => {
  it('spaces a card graded Good (4) at 1, 6, 15, 38 days, keeping the ease at 2.5', () => {
    // 6 * 2.5 = 15; 15 * 2.5 = 37.5, rounded to 38. A 4 changes the ease by 0.1 - 1 * 0.1 = 0.
    expect([1, 2, 3, 4].map((n) => run(...Array<number>(n).fill(4)))).toEqual([
      { easeFactor: 2.5, intervalDays: 1, repetitions: 1 },
      { easeFactor: 2.5, intervalDays: 6, repetitions: 2 },
      { easeFactor: 2.5, intervalDays: 15, repetitions: 3 },
      { easeFactor: 2.5, intervalDays: 38, repetitions: 4 },
    ]);
  });

  it('changes the ease by +0.1 for a 5, -0.14 for a 3, -0.54 for a 1, -0.8 for a 0', () => {
    // EF + 0.1 - (5 - q) * (0.08 + 0.02 * (5 - q)): q = 3 -> 0.1 - 2 * 0.12 = -0.14.
    expect([5, 3, 1, 0].map((g) => sm2(NEW_CARD, g).easeFactor)).toEqual([2.6, 2.36, 1.96, 1.7]);
  });

  it('uses the ease from before the review for the interval it sets', () => {
    // 4, 4 -> interval 6, ease 2.5. Then a 5: interval 6 * 2.5 = 15 (not 6 * 2.6), ease 2.6.
    expect(run(4, 4, 5)).toEqual({ easeFactor: 2.6, intervalDays: 15, repetitions: 3 });
  });

  it('starts a forgotten card again at 1 day and lowers its ease (SRS: after every review)', () => {
    const before = run(4, 4, 4); // 15 days, 3 in a row
    expect(sm2(before, 2)).toEqual({ easeFactor: 2.18, intervalDays: 1, repetitions: 0 }); // 2.5 - 0.32
    // Remembered again: 1 day, then 6, then 6 * 2.18 = 13.08 -> 13, sooner than the 15 before.
    expect(run(4, 4, 4, 2, 4, 4, 4)).toEqual({ easeFactor: 2.18, intervalDays: 13, repetitions: 3 });
  });

  it('never lets the ease fall below 1.3', () => {
    expect(run(0, 0, 0, 0, 0).easeFactor).toBe(MIN_EASE);
    expect(sm2({ easeFactor: 1.35, intervalDays: 1, repetitions: 0 }, 1).easeFactor).toBe(MIN_EASE);
  });

  it('refuses a grade that is not a whole number from 0 to 5', () => {
    for (const bad of [-1, 6, 2.5, Number.NaN]) expect(() => sm2(NEW_CARD, bad)).toThrow(RangeError);
  });
});

describe('dueAfter', () => {
  it('adds whole days', () => {
    expect(dueAfter(new Date('2026-12-16T21:00:00Z'), 6).toISOString()).toBe('2026-12-22T21:00:00.000Z');
  });
});

describe('schedule', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const todayEnd = new Date('2026-12-17T00:00:00Z');
  // Reviewed 4, 4: 6 days, ease 2.5. dueAt decides whether it is due today.
  const card = (dueAt: string): Scheduled => ({ ...run(4, 4), dueAt: new Date(dueAt) });

  it('runs SM-2 for a new card and for a card due today, and dates it from now', () => {
    expect(schedule(undefined, 4, now, todayEnd)).toEqual({ ...run(4), dueAt: new Date('2026-12-17T10:00:00Z'), early: false });
    // Due later today (before the student's day ends) still counts as due: 6 * 2.5 = 15 days.
    expect(schedule(card('2026-12-16T22:00:00Z'), 4, now, todayEnd)).toMatchObject({ intervalDays: 15, repetitions: 3, early: false });
  });

  it('keeps the schedule of a card remembered before it is due (extra practice)', () => {
    const due = card('2026-12-20T09:00:00Z');
    for (const grade of [3, 4, 5]) {
      // Not 15 days, not a higher ease: exactly as before, due on the same day.
      expect(schedule(due, grade, now, todayEnd)).toEqual({ ...due, early: true });
    }
    // Due at the very first moment of tomorrow: not due today, so still early.
    expect(schedule(card('2026-12-17T00:00:00Z'), 5, now, todayEnd).early).toBe(true);
  });

  it('starts a card forgotten early again at 1 day, as SM-2 does', () => {
    expect(schedule(card('2026-12-20T09:00:00Z'), 1, now, todayEnd)).toEqual({
      easeFactor: 1.96,
      intervalDays: 1,
      repetitions: 0,
      dueAt: new Date('2026-12-17T10:00:00Z'),
      early: false,
    });
  });
});
