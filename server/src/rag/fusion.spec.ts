import { reciprocalRankFusion, RRF_K } from './fusion.ts';

const items = (...ids: string[]) => ids.map((id) => ({ id }));

describe('reciprocalRankFusion', () => {
  it('puts an item that is high in both lists above one that tops only one list', () => {
    // b: 1/(60+1) + 1/(60+0) = 0.0331;  a: 1/60 = 0.0167;  c: 1/61 = 0.0164
    const fused = reciprocalRankFusion([items('a', 'b'), items('b', 'c')]);
    expect(fused.map((i) => i.id)).toEqual(['b', 'a', 'c']);
  });

  it('scores by position only: 1 / (k + rank), rank from 0', () => {
    expect(RRF_K).toBe(60);
    // x: 1/60 + 1/63 = 0.03254;  y: 1/61 + 1/61 = 0.03279 -> y wins, though x was first once.
    const fused = reciprocalRankFusion([items('x', 'y'), items('a', 'y', 'b', 'x')]);
    expect(fused.map((i) => i.id)).toEqual(['y', 'x', 'a', 'b']);
  });

  it('keeps each item once, as first seen, and handles empty lists', () => {
    const first = { id: 'a', from: 'vector' };
    const fused = reciprocalRankFusion([[first], [{ id: 'a', from: 'keyword' }], []]);
    expect(fused).toEqual([first]);
    expect(reciprocalRankFusion([[], []])).toEqual([]);
  });
});
