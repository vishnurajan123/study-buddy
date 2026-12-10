import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DOCUMENTS_QUERY_KEY } from '@/hooks/queries/use-documents';
import { uploadDocument } from '@/services/documents';

// Uploads one file (POST /api/documents, multipart). Call mutateAsync(file) once per file.
export function useUploadDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadDocument,
    // Mark the cached list stale: the documents table refetches it, so it never shows the old list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DOCUMENTS_QUERY_KEY }),
  });
}
