import { QueryCache, QueryClient, isServer } from '@tanstack/react-query';
import axios from 'axios';
import { logoutUser } from '@/services/auth';

const MAX_RETRIES = 2;

function isUnauthorized(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 401;
}

// A 401 from any query means the cookie's token is no longer accepted (expired, or the user
// was deleted). Delete the cookie first, otherwise proxy.ts would bounce /login straight back
// to the page we are leaving, then do a full page load of /login so every cache starts empty.
// Also used by the chat page (its requests do not go through TanStack Query).
let endingSession = false;
export async function endSession() {
  if (endingSession) return; // several queries can fail at once; log out only once
  endingSession = true;
  await logoutUser();
  window.location.assign('/login');
}

function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (!isServer && isUnauthorized(error)) void endSession();
      },
    }),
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
