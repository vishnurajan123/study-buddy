import { useQuery } from '@tanstack/react-query';
import { getReviewQueue } from '@/services/review';

export const REVIEW_QUEUE_QUERY_KEY = ['review', 'queue'];

// Today's review queue. The time zone is not part of the key: it is read inside the request, and
// it does not change while the page is open.
export function useReviewQueue() {
  return useQuery({ queryKey: REVIEW_QUEUE_QUERY_KEY, queryFn: getReviewQueue });
}
