/**
 * Normalise a business website typed by a vendor. "example.com" becomes
 * "https://example.com". Returns null for an empty value and an error for
 * anything that is not a plausible public http(s) URL.
 */
export function normalizeWebsite(raw: string | null | undefined, lang: 'vi' | 'en' = 'en'): { ok: true; value: string | null } | { ok: false; error: string } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { ok: true, value: null };
  const invalid = {
    ok: false as const,
    error: lang === 'vi'
      ? 'Hãy nhập địa chỉ website hợp lệ, ví dụ https://website-cua-ban.com (hoặc để trống).'
      : 'Enter a valid website address, like https://yourbusiness.com (or leave it blank).',
  };
  if (/\s/.test(trimmed) || trimmed.length > 500) return invalid;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : 'https://' + trimmed.replace(/^\/+/, '');
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return invalid;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return invalid;
  if (url.username || url.password) return invalid;
  const host = url.hostname.toLowerCase();
  const labels = host.split('.');
  if (labels.length < 2 || labels.some((label) => !/^[a-z0-9-]{1,63}$/.test(label) || label.startsWith('-') || label.endsWith('-'))) return invalid;
  if (!/^[a-z]{2,63}$/.test(labels[labels.length - 1] ?? '') && !/^xn--[a-z0-9-]+$/.test(labels[labels.length - 1] ?? '')) return invalid;
  let value = url.toString();
  if (url.pathname === '/' && !url.search && !url.hash && !trimmed.endsWith('/')) value = value.replace(/\/$/, '');
  return { ok: true, value };
}
