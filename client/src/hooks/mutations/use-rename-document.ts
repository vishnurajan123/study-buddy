import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { RenameDocumentInput } from 'core';
import { DOCUMENTS_QUERY_KEY } from '@/hooks/queries/use-documents';
import { renameDocument } from '@/services/documents';

// PATCH /api/documents/:id. mutate({ id, title }).
export function useRenameDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: RenameDocumentInput & { id: string }) => renameDocument(id, input),
    // Mark the cached list stale: the documents table refetches it, so it never shows the old list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY }),
  });
}
