import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DOCUMENTS_QUERY_KEY } from '@/hooks/queries/use-documents';
import { findTopics } from '@/services/documents';

// POST /api/documents/:id/topics. mutate(id).
export function useFindTopics() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: findTopics,
    // The list refetches, sees 'processing', and starts polling until the topics are there.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY }),
  });
}
