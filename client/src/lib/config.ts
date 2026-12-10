// Where the NestJS API lives (from client/.env). Only the Next.js server talks to it directly:
// the browser calls /api on our own origin and proxy.ts forwards it here (see proxy.ts).
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// Name of the httpOnly cookie that holds the API's access token (JWT).
// Set by the login/register Server Actions, read by proxy.ts, deleted by logout.
export const SESSION_COOKIE = 'sb_session';
