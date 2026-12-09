import { QueryClient, isServer } from '@tanstack/react-query';
import axios from 'axios';

const MAX_RETRIES = 2;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Data counts as fresh for 1 minute: no refetch on every mount within that time.
        staleTime: 60 * 1000,
        // Retry network errors and 5xx, but not 4xx: a 401/403/404 won't change on retry,
        // and retrying would delay the error message by several seconds of backoff.
        retry: (failureCount, error) => {
          const status = axios.isAxiosError(error) ? error.response?.status : undefined;
          if (status !== undefined && status >= 400 && status < 500) return false;
          return failureCount < MAX_RETRIES;
        },
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

// Server: a new client per request, so one user's cached data never leaks to another.
// Browser: one client for the whole session, so the cache survives page navigation.
export function getQueryClient() {
  if (isServer) return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
