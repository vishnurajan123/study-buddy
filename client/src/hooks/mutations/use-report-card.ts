import { useMutation, useQueryClient } from '@tanstack/react-query';
import { reportCard } from '@/services/cards';
import { refreshCards } from './refresh-cards';

// POST /api/cards/:id/report (FR-16). mutate(id).
export function useReportCard(topicId: string) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: reportCard, onSuccess: () => refreshCards(queryClient, topicId) });
}
