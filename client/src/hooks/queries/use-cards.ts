import { useQuery } from '@tanstack/react-query';
import { listCards } from '@/services/cards';

export const CARDS_QUERY_KEY = ['cards'];

// A topic's cards. enabled false = not yet (while they are being made there is nothing to list).
export function useCards(topicId: string, enabled = true) {
  return useQuery({
    queryKey: [...CARDS_QUERY_KEY, topicId],
    queryFn: () => listCards(topicId),
    enabled,
  });
}
