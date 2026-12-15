// Reciprocal Rank Fusion (SRS 8.2 step 3): merges several ranked lists into one.
//
// Vector search and keyword search score in different units (a cosine distance vs a word-match
// rank), so their scores cannot be added. RRF ignores the scores and uses only the positions:
//
//   score(item) = sum over the lists it appears in of 1 / (k + rank)      (rank starts at 0)
//
// An item near the top of both lists beats one at the top of only one. k = 60 (from the original
// paper) flattens the curve, so first place is not worth hugely more than fifth.
export const RRF_K = 60;

export function reciprocalRankFusion<T extends { id: string }>(lists: T[][], k = RRF_K): T[] {
  const fused = new Map<string, { item: T; score: number }>();
  for (const list of lists) {
    list.forEach((item, rank) => {
      const entry = fused.get(item.id) ?? { item, score: 0 };
      entry.score += 1 / (k + rank);
      fused.set(item.id, entry);
    });
  }
  // Highest score first; Array.sort is stable, so ties keep their first-seen order.
  return [...fused.values()].sort((a, b) => b.score - a.score).map((entry) => entry.item);
}
