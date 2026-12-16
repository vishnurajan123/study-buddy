import { useMutation, useQueryClient } from '@tanstack/react-query';
import { submitReview } from '@/services/review';
import { markProgressOld } from './mark-progress-old';

// POST /api/review/:cardId. mutate({ cardId, button }).
export function useSubmitReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: submitReview,
    // Each grade changes the queue and the dashboard, but the session on screen works from the deck
    // it started with: mark both old without fetching them (see mark-progress-old.ts).
    onSuccess: () => markProgressOld(queryClient),
  });
}
