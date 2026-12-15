import { useQuery } from '@tanstack/react-query';
import { getTopic } from '@/services/cards';

export const TOPICS_QUERY_KEY = ['topics'];

// One topic with its card status. While its cards are being made, it asks again every 2 s, so the
// page moves on by itself when the background job finishes (like the documents list does).
export function useTopic(id: string) {
  return useQuery({
    queryKey: [...TOPICS_QUERY_KEY, id],
    queryFn: () => getTopic(id),
    refetchInterval: (query) => (query.state.data?.cardsStatus === 'generating' ? 2000 : false),
  });
}
