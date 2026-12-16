import { isWeak, MASTERY_START, nextMastery } from './mastery.ts';

describe('nextMastery', () => {
  it('moves 30% of the way to 1 for a right answer and to 0 for a wrong one', () => {
    expect(nextMastery(MASTERY_START, true)).toBe(0.65); // 0.7 * 0.5 + 0.3
    expect(nextMastery(MASTERY_START, false)).toBe(0.35); // 0.7 * 0.5
  });

  it('weights recent answers more: the same answers in a different order end differently', () => {
    const play = (answers: boolean[]) => answers.reduce(nextMastery, MASTERY_START);
    expect(play([true, true, false])).toBe(0.5285); // 0.65 -> 0.755 -> 0.5285: a recent miss hurts
    expect(play([false, true, true])).toBe(0.6815); // 0.35 -> 0.545 -> 0.6815: an old miss has faded
  });

  it('stays between 0 and 1', () => {
    expect(Array(50).fill(false).reduce(nextMastery, 1)).toBeGreaterThanOrEqual(0);
    expect(Array(50).fill(true).reduce(nextMastery, 0)).toBeLessThanOrEqual(1);
  });
});

describe('isWeak', () => {
  it('is below 0.6, and only after 3 answers', () => {
    expect(isWeak(0.35, 1)).toBe(false); // one miss on a new topic is not enough to judge
    expect(isWeak(0.5285, 3)).toBe(true);
    expect(isWeak(0.6, 10)).toBe(false);
  });
});
