import { oneAtATime } from './one-at-a-time.ts';

const tick = () => new Promise((r) => setTimeout(r, 5));

describe('oneAtATime', () => {
  it('never runs two calls at once and keeps their order', async () => {
    let running = 0;
    let most = 0;
    const order: number[] = [];
    const job = (n: number) => async () => {
      running++;
      most = Math.max(most, running);
      await tick();
      order.push(n);
      running--;
      return n;
    };
    expect(await Promise.all([1, 2, 3].map((n) => oneAtATime(job(n))))).toEqual([1, 2, 3]);
    expect(order).toEqual([1, 2, 3]);
    expect(most).toBe(1);
  });

  it('a failing call does not block the next one', async () => {
    const failed = oneAtATime(async () => {
      throw new Error('model failed');
    });
    const next = oneAtATime(async () => 'next ran');
    await expect(failed).rejects.toThrow('model failed');
    await expect(next).resolves.toBe('next ran');
  });
});
