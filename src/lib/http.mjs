/**
 * Only follow same-site relative paths. Blocks open redirects.
 * @param {string | null | undefined} raw
 * @param {string} [fallback]
 */
export function safeNext(raw, fallback = '/directory') {
  if (!raw) return fallback;
  const value = raw.trim();
  if (!value || value.length > 2000) return fallback;
  if (!value.startsWith('/')) return fallback;
  if (value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (value.includes('\\') || value.includes('://')) return fallback;
  if (/[\u0000-\u001F\u007F]/.test(value)) return fallback;
  if (value === '/auth/reset' || value.startsWith('/auth/reset?')) {
    return value;
  }
  if (
    value === '/login' ||
    value.startsWith('/login?') ||
    value.startsWith('/login/') ||
    value === '/logout' ||
    value.startsWith('/logout?') ||
    value.startsWith('/auth')
  ) {
    return fallback;
  }
  if (value === '/directory/terms-accept' || value.startsWith('/directory/terms-accept?')) {
    return fallback;
  }
  return value;
}

/**
 * Reject cross-site form posts. A missing Origin is allowed only when the
 * browser says the request is same-origin (or does not send the hint).
 * @param {Request} request
 */
export function isSameOriginPost(request) {
  const origin = request.headers.get('origin');
  let expectedHost;
  try {
    expectedHost = new URL(request.url).host;
  } catch {
    return false;
  }
  if (origin) {
    try {
      return new URL(origin).host === expectedHost;
    } catch {
      return false;
    }
  }
  const fetchSite = request.headers.get('sec-fetch-site');
  return !fetchSite || fetchSite === 'same-origin' || fetchSite === 'none';
}
