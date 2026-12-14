/**
 * Currency helpers for the vendor claim form.
 * Vendors quote in VND by default. Couples always see AUD, converted at the site rate.
 */
export const CURRENCY_OPTIONS = ['VND', 'AUD', 'USD'] as const;
export type VendorCurrency = (typeof CURRENCY_OPTIONS)[number];
export const DEFAULT_CURRENCY: VendorCurrency = 'VND';

/** VND per 1 AUD, the rate used across the site. */
export const VND_PER_AUD = 18146;
/** USD to AUD, from the calculator's fixed ECB rates (src/data/exchange-rates.ts). */
export const AUD_PER_USD = 1.5172;

export function isCurrency(value: unknown): value is VendorCurrency {
  return typeof value === 'string' && (CURRENCY_OPTIONS as readonly string[]).includes(value);
}

type LocaleLang = 'vi' | 'en';
const LOCALE: Record<LocaleLang, string> = { vi: 'vi-VN', en: 'en-AU' };

/** VND has no minor unit. 15000000 -> "15.000.000 ₫" (vi) or "15,000,000 ₫" (en). */
export function formatMoney(amount: number, currency: string, lang: LocaleLang = 'vi'): string {
  if (!Number.isFinite(amount)) return '';
  if (currency === 'VND') return new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 0 }).format(Math.round(amount)) + ' ₫';
  const symbol = currency === 'AUD' ? 'A$' : currency === 'USD' ? 'US$' : currency + ' ';
  return symbol + new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 2 }).format(amount);
}

/** Convert to whole AUD for couple-facing display. Returns null for an unknown currency. */
export function toAud(amount: number, currency: string): number | null {
  if (!Number.isFinite(amount)) return null;
  if (currency === 'AUD') return amount;
  if (currency === 'VND') return amount / VND_PER_AUD;
  if (currency === 'USD') return amount * AUD_PER_USD;
  return null;
}

/** Round a converted AUD figure so it does not look falsely precise. */
export function roundAud(aud: number): number {
  if (aud >= 5000) return Math.round(aud / 100) * 100;
  if (aud >= 500) return Math.round(aud / 10) * 10;
  return Math.round(aud);
}

/**
 * Read what a vendor typed into a money box.
 * vi uses "." for thousands and "," for decimals; en the other way round. VND never has decimals.
 * Returns a plain number string ("15000000", "1500.5") or '' when nothing usable was typed.
 */
export function parseMoneyInput(text: string, currency: string, lang: LocaleLang): string {
  const raw = text.replace(/[\s\u00a0₫đ]|vnd|aud|usd|a\$|us\$|\$/gi, '');
  if (!raw) return '';
  if (currency === 'VND') return raw.replace(/\D/g, '');
  const decimalMark = lang === 'vi' ? ',' : '.';
  const groupMark = lang === 'vi' ? '.' : ',';
  const cleaned = raw.split(groupMark).join('').replace(decimalMark, '.').replace(/[^0-9.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  const frac = rest.join('').slice(0, 2);
  const out = frac ? whole + '.' + frac : whole;
  return /^\d+(\.\d+)?$/.test(out) ? out : '';
}

/** Format a plain number string for display inside the box while the vendor types. */
export function formatMoneyInput(plain: string, currency: string, lang: LocaleLang): string {
  if (!plain) return '';
  const [whole, frac] = plain.split('.');
  const grouped = new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 0 }).format(Number(whole || '0'));
  if (currency === 'VND' || frac === undefined) return grouped;
  return grouped + (lang === 'vi' ? ',' : '.') + frac;
}
