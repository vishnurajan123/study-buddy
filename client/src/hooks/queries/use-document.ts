import { useQuery } from '@tanstack/react-query';
import { getDocument } from '@/services/documents';
import { DOCUMENTS_QUERY_KEY } from './use-documents';

// One document with its topics. The key starts with ['documents'], so everything that refreshes
// the list (upload, rename, delete) refreshes this too. id null = not needed yet: no request.
export function useDocument(id: string | null) {
  return useQuery({
    queryKey: [...DOCUMENTS_QUERY_KEY, id],
    queryFn: () => getDocument(id!),
    enabled: id !== null,
  });
}
