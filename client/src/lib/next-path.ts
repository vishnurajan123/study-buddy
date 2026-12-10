// Where to go after login: the page proxy.ts was protecting (?next=/documents), else home.
// Only same-site paths are allowed. Without this check, a link like /login?next=https://evil.example
// would send a freshly logged-in user to another site (an "open redirect").
export function getNextPath(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  return next;
}
