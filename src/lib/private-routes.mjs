/**
 * Members-only paths. `/directory-terms` is public and must stay out of both lists.
 * Keep `public/robots.txt` in step with `isPrivatePath`.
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
    pathname.startsWith('/directory/')
  );
}

/** Signed-in members only. The terms gate also applies, except on the accept page. */
export function isProtectedPath(pathname) {
  return (
    pathname === '/account' ||
    pathname.startsWith('/account/') ||
    pathname === '/directory' ||
    pathname.startsWith('/directory/')
  );
}

export function isTermsAcceptPath(pathname) {
  return pathname === '/directory/terms-accept';
}
