import { NextResponse, type NextRequest } from 'next/server';
import { API_URL, SESSION_COOKIE } from '@/lib/config';

// proxy.ts (called middleware.ts before Next.js 16) runs on the server before every matched
// request, before any page renders. It does two jobs:
//
// 1. API forwarding: the browser calls /api/... on our own origin. We forward the request to
//    NestJS and add `Authorization: Bearer <token>` from the httpOnly cookie. This is how the
//    token reaches the API even though no browser JavaScript can read it.
// 2. Page guard: no cookie -> send the visitor to /login; already logged in -> skip /login and /register.
//
// The guard only checks that the cookie EXISTS. It does not verify the token (that needs the JWT
// secret, which only the API has). It is a fast, optimistic redirect for a nicer experience; the
// real check happens in NestJS on every API call. An expired or forged cookie gets a 401 there,
// and lib/query-client.ts then logs the user out.

const AUTH_PAGES = ['/login', '/register'];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const headers = new Headers(request.headers);
    headers.delete('cookie'); // the API needs only the token, not our cookies
    if (token) headers.set('authorization', `Bearer ${token}`);
    else headers.delete('authorization'); // ignore any header the browser sent itself
    // Built by string concatenation, not new URL(path, base): the host is always API_URL's,
    // so a crafted path like //evil.example can never send the token to another server.
    return NextResponse.rewrite(new URL(`${API_URL}${pathname}${search}`), { request: { headers } });
  }

  const isAuthPage = AUTH_PAGES.includes(pathname);

  if (!token && !isAuthPage) {
    const loginUrl = new URL('/login', request.url);
    // Remember where they were going, so login can send them back (see lib/next-path.ts).
    if (pathname !== '/') loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (token && isAuthPage) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Run on everything except Next's own build files, the favicon and files in public/icons.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/).*)'],
};
