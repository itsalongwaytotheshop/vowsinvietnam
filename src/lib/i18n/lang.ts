/**
 * Language for vendor-facing pages (the /claim form and its states).
 * Vietnamese is the default there. The couple-facing site is English-only and does not use this.
 * Order of precedence: ?lang= in the URL, then the vv_lang cookie, then Vietnamese.
 */
export type Lang = 'vi' | 'en';

export const LANG_COOKIE = 'vv_lang';
export const DEFAULT_VENDOR_LANG: Lang = 'vi';

export function isLang(value: unknown): value is Lang {
  return value === 'vi' || value === 'en';
}

/** Parse a stored or requested value. Accepts vi, vi-VN, en, en-AU and so on. */
export function parseLang(value: unknown): Lang | null {
  if (typeof value !== 'string') return null;
  const short = value.trim().toLowerCase().slice(0, 2);
  return isLang(short) ? short : null;
}

interface CookieJar {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options?: Record<string, unknown>): void;
}

/** Resolve the language and, when it came from ?lang=, remember it in a one-year cookie. */
export function resolveVendorLang(url: URL, cookies: CookieJar): Lang {
  const fromQuery = parseLang(url.searchParams.get('lang'));
  if (fromQuery) {
    cookies.set(LANG_COOKIE, fromQuery, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', secure: url.protocol === 'https:' });
    return fromQuery;
  }
  return parseLang(cookies.get(LANG_COOKIE)?.value) ?? DEFAULT_VENDOR_LANG;
}

/** Language an API request asked for (JSON body field, then the cookie header). */
export function langFromRequest(bodyLang: unknown, cookieHeader: string | null): Lang {
  const fromBody = parseLang(bodyLang);
  if (fromBody) return fromBody;
  const match = (cookieHeader ?? '').match(new RegExp('(?:^|;\\s*)' + LANG_COOKIE + '=([^;]+)'));
  return parseLang(match?.[1]) ?? DEFAULT_VENDOR_LANG;
}

export function htmlLang(lang: Lang): string {
  return lang === 'vi' ? 'vi' : 'en-AU';
}
