import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteCard } from '@/services/cards';
import { refreshCards } from './refresh-cards';

// DELETE /api/cards/:id. mutate(id).
export function useDeleteCard(topicId: string) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: deleteCard, onSuccess: () => refreshCards(queryClient, topicId) });
}
