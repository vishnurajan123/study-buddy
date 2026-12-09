import { useQuery } from '@tanstack/react-query';
import { getHealth } from '@/services/health';

// API health status. TanStack Query caches it under ['health'], retries failures,
// and refetches when the browser tab regains focus.
export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
  });
}
