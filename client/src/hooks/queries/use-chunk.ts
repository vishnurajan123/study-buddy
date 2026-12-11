import { useQuery } from '@tanstack/react-query';
import { getChunk } from '@/services/chat';

// The text of one excerpt, for the source panel. id null = no panel open: no request.
// staleTime Infinity: an excerpt's text never changes (re-processing a document makes new ids).
export function useChunk(id: string | null) {
  return useQuery({
    queryKey: ['chunks', id],
    queryFn: () => getChunk(id!),
    enabled: id !== null,
    staleTime: Infinity,
  });
}
