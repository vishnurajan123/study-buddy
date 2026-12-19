// Where the NestJS API lives. Only the Next.js server talks to it directly: the browser calls /api
// on our own origin and proxy.ts forwards it here (see proxy.ts).
//
// API_URL is read when the server runs, so one Docker image works anywhere (set it in the host's
// settings). NEXT_PUBLIC_ variables are different: Next writes their value into the code at build
// time, so a deployed image would keep whatever the build machine had. NEXT_PUBLIC_API_URL stays
// as the fallback for the existing client/.env in development.
export const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// Name of the httpOnly cookie that holds the API's access token (JWT).
// Set by the login/register Server Actions, read by proxy.ts, deleted by logout.
export const SESSION_COOKIE = 'sb_session';
