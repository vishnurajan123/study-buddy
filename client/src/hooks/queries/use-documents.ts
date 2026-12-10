import { useQuery } from '@tanstack/react-query';
import { listDocuments } from '@/services/documents';

export const DOCUMENTS_QUERY_KEY = ['documents'];

// The logged-in user's documents, newest first. Step 2 adds polling while any is processing.
export function useDocuments() {
  return useQuery({ queryKey: DOCUMENTS_QUERY_KEY, queryFn: listDocuments });
}
