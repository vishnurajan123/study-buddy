import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UpdateCardInput } from 'core';
import { updateCard } from '@/services/cards';
import { refreshCards } from './refresh-cards';

// PATCH /api/cards/:id. mutate({ id, front, back }).
export function useUpdateCard(topicId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateCardInput & { id: string }) => updateCard(id, input),
    onSuccess: () => refreshCards(queryClient, topicId),
  });
}
