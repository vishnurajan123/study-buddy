import { useMutation, useQueryClient } from '@tanstack/react-query';
import { generateCards } from '@/services/cards';
import { refreshCards } from './refresh-cards';

// POST /api/topics/:id/cards/generate. The topic refetches, reads 'generating' and starts polling.
export function useGenerateCards(topicId: string) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: () => generateCards(topicId), onSuccess: () => refreshCards(queryClient, topicId) });
}
