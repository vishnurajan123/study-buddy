import { useQuery } from '@tanstack/react-query';
import { getMe } from '@/services/auth';

// Query key shared with the login/register/logout hooks, which write to or clear this cache entry.
export const ME_QUERY_KEY = ['me'] as const;

// The logged-in user. A 401 here (expired or invalid token) logs the user out: see lib/query-client.ts.
export function useMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: getMe });
}
