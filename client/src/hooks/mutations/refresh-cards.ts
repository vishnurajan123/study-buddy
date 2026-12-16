import type { QueryClient } from '@tanstack/react-query';
import { CARDS_QUERY_KEY } from '@/hooks/queries/use-cards';
import { DOCUMENTS_QUERY_KEY } from '@/hooks/queries/use-documents';
import { REVIEW_QUEUE_QUERY_KEY } from '@/hooks/queries/use-review-queue';
import { TOPICS_QUERY_KEY } from '@/hooks/queries/use-topic';

// After any change to a topic's cards, four cached reads are stale: the cards, the topic (its card
// status and count), the documents (the topics dialog shows counts too) and the review queue (a
// new card joins it, a reported or deleted one leaves it). All card mutations
// call this in onSuccess, so the screen never shows the old state.
export function refreshCards(queryClient: QueryClient, topicId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: [...CARDS_QUERY_KEY, topicId] }),
    queryClient.invalidateQueries({ queryKey: [...TOPICS_QUERY_KEY, topicId] }),
    queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: REVIEW_QUEUE_QUERY_KEY }),
  ]);
}
