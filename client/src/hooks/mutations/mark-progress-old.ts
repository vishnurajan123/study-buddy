import type { QueryClient } from '@tanstack/react-query';
import { DASHBOARD_QUERY_KEY } from '@/hooks/queries/use-dashboard';
import { REVIEW_QUEUE_QUERY_KEY } from '@/hooks/queries/use-review-queue';

// After anything that changes study progress (a card graded, a quiz question answered, a card
// added, edited, reported or deleted), the dashboard and the review queue are out of date: counts,
// streak, mastery, and which cards are due or extra.
//
// refetchType 'none' marks them old without fetching them now: a review session works from a
// fixed deck and must not refetch after every card. The next screen that shows them (Today,
// /review) fetches them fresh when it mounts.
export function markProgressOld(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEY, refetchType: 'none' }),
    queryClient.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY, refetchType: 'none' }),
  ]);
}
