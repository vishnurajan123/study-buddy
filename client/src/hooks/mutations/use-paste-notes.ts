import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DOCUMENTS_QUERY_KEY } from '@/hooks/queries/use-documents';
import { pasteNotes } from '@/services/documents';

// Saves pasted notes as a document (POST /api/documents/text).
export function usePasteNotes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: pasteNotes,
    // Mark the cached list stale: the documents table refetches it, so it never shows the old list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY }),
  });
}
