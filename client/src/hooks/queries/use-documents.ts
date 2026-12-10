import { useQuery } from '@tanstack/react-query';
import { listDocuments } from '@/services/documents';

export const DOCUMENTS_QUERY_KEY = ['documents'];

// How often to ask again while a document is being processed.
const POLL_MS = 2000;

// The logged-in user's documents, newest first.
//
// Processing happens in a worker on the server, which cannot tell the browser when it is done.
// So while any document is 'processing', the query asks again every 2 seconds ("polling"); once
// none is, refetchInterval returns false and the polling stops. The badges update by themselves.
export function useDocuments() {
  return useQuery({
    queryKey: DOCUMENTS_QUERY_KEY,
    queryFn: listDocuments,
    refetchInterval: (query) => (query.state.data?.some((d) => d.status === 'processing') ? POLL_MS : false),
  });
}
