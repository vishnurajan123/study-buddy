import axios from 'axios';
import { API_URL } from '@/lib/config';

// Shared HTTP client for our API. Every service calls the API through this.
// Axios rejects on any non-2xx status, so callers never check res.ok.
//
// - In the browser it calls /api on our own origin (localhost:3000). proxy.ts forwards those
//   requests to NestJS and adds the token from the httpOnly cookie, which JavaScript cannot read.
// - On the Next.js server (Server Actions) it calls NestJS directly.
export const api = axios.create({
  baseURL: typeof window === 'undefined' ? `${API_URL}/api` : '/api',
});

// NestJS error body: { statusCode: 400, message: 'Bad Request' | ['email: Enter a valid email address', ...], error: 'Bad Request' }
type NestErrorBody = { message?: string | string[]; error?: string };

// Turns a failed request into a message for the UI. Prefers the server's `message`;
// falls back to axios's own message (e.g. 'Network Error' when the API is down).
export function getErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError<NestErrorBody>(err)) {
    const message = err.response?.data?.message;
    if (Array.isArray(message)) return message.join(', ');
    return message ?? err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

// True when a read by id failed because there is nothing to show: 404 (no such thing, or another
// user's: the API answers both the same way) or 400 (the id in the URL is not even a valid id).
// Trying again cannot help, so the UI shows "not found" with a way back instead of "Try again".
export function isNotFound(err: unknown): boolean {
  const status = axios.isAxiosError(err) ? err.response?.status : undefined;
  return status === 404 || status === 400;
}
