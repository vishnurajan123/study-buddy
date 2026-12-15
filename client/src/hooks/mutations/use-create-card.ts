import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createCard } from '@/services/cards';
import { refreshCards } from './refresh-cards';

// POST /api/cards: the student's own card. mutate({ front, back }).
export function useCreateCard(topicId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sides: { front: string; back: string }) => createCard({ topicId, ...sides }),
    onSuccess: () => refreshCards(queryClient, topicId),
  });
}
