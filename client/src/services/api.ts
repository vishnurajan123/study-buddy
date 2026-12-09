import axios from 'axios';

// Base address of the NestJS API (from client/.env).
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// Shared HTTP client for our API. Every service calls the API through this.
// Axios rejects on any non-2xx status, so callers never check res.ok.
export const api = axios.create({ baseURL: `${API_URL}/api` });

// NestJS error body: { statusCode: 400, message: 'Bad Request' | ['email must be an email', ...], error: 'Bad Request' }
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
