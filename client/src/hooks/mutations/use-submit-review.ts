import { useMutation, useQueryClient } from '@tanstack/react-query';
import { REVIEW_QUEUE_QUERY_KEY } from '@/hooks/queries/use-review-queue';
import { submitReview } from '@/services/review';

// POST /api/review/:cardId. mutate({ cardId, button }).
export function useSubmitReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: submitReview,
    // Each grade changes the queue, but the session on screen works from the deck it started with.
    // refetchType 'none' only marks the cached queue as old: nothing is fetched now (that would be
    // one wasted request per card), and the next screen that reads the queue fetches it fresh.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY, refetchType: 'none' }),
  });
}
