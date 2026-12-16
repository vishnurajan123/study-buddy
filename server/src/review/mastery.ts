// Mastery: how well a student knows a topic, from 0 to 1 (FR-20, FR-21, SRS 8.5).
//
// A moving average that weights recent answers more: each answer moves the score 30% of the way to
// 1 (right) or to 0 (wrong). So the last answer counts 30%, the one before 21%, then 15%... An old
// mistake fades out; a run of recent mistakes pulls the score down fast.
//
// Both kinds of answer count: a quiz answer (right or wrong) and a flashcard review (a grade of 3
// or more counts as right, as in SM-2).
//
// Starting point: a topic nobody has answered on starts at 0.5, "we don't know yet". That is below
// the weak line, so a topic only counts as weak after a few answers: otherwise every new topic
// would be weak, and each would trigger new questions from the model (tokens) before the student
// even started.

export const MASTERY_START = 0.5;
export const MASTERY_WEIGHT = 0.3; // how much the newest answer counts
export const WEAK_BELOW = 0.6; // FR-21
export const ANSWERS_BEFORE_WEAK = 3;

export function nextMastery(mastery: number, correct: boolean): number {
  // Rounded to 4 decimals: enough for a 0-100% bar, and equal values compare equal.
  return Math.round(((1 - MASTERY_WEIGHT) * mastery + MASTERY_WEIGHT * (correct ? 1 : 0)) * 10_000) / 10_000;
}

export function isWeak(mastery: number, answerCount: number): boolean {
  return answerCount >= ANSWERS_BEFORE_WEAK && mastery < WEAK_BELOW;
}
