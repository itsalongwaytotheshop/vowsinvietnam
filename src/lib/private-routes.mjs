/**
 * Members-only paths. `/directory-terms` is public and must stay out of both lists.
 * robots.txt is generated from src/lib/crawl.mjs and must keep these paths disallowed.
 */

/** Not indexed, not cached, and omitted from the sitemap. */
export function isPrivatePath(pathname) {
  return (
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/logout' ||
    pathname.startsWith('/logout/') ||
    pathname === '/auth' ||
    pathname.startsWith('/auth/') ||
    pathname === '/account' ||
    pathname.startsWith('/account/') ||
    pathname === '/directory' ||
    pathname.startsWith('/directory/') ||
    pathname === '/brief' ||
    pathname.startsWith('/brief/') ||
    pathname === '/inbox' ||
    pathname.startsWith('/inbox/') ||
    pathname === '/claim' ||
    pathname.startsWith('/claim/') ||
    // Private customer preview of hidden test vendors, gated by a secret key.
    pathname === '/preview' ||
    pathname.startsWith('/preview/') ||
    // JSON routes that read the member session from locals. They answer 401 themselves.
    pathname === '/api/brief' ||
    pathname === '/api/enquiries' ||
    pathname.startsWith('/api/enquiries/')
  );
}

/** Signed-in members only. The terms gate also applies, except on the accept page. */
export function isProtectedPath(pathname) {
  return (
    pathname === '/account' ||
    pathname.startsWith('/account/') ||
    pathname === '/directory' ||
    pathname.startsWith('/directory/') ||
    pathname === '/brief' ||
    pathname.startsWith('/brief/') ||
    pathname === '/inbox' ||
    pathname.startsWith('/inbox/')
  );
}

export function isTermsAcceptPath(pathname) {
  return pathname === '/directory/terms-accept';
}
