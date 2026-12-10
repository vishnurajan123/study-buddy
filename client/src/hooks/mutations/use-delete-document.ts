import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DOCUMENTS_QUERY_KEY } from '@/hooks/queries/use-documents';
import { deleteDocument } from '@/services/documents';

// DELETE /api/documents/:id. mutate(id).
export function useDeleteDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteDocument,
    // Mark the cached list stale: the documents table refetches it, so it never shows the old list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY }),
  });
}
