/**
 * Fixed exchange rates for the wedding calculator.
 * European Central Bank reference rates via Frankfurter, 9 December 2026.
 * Not a live rate. One US dollar buys the figure below.
 */
export const EXCHANGE_RATE_DATE = '2026-12-09';
export const EXCHANGE_RATE_LABEL = '9 December 2026';
export const EXCHANGE_RATE_SOURCE = 'European Central Bank reference rates via Frankfurter';

export const EXCHANGE_RATES = {
  USD: { symbol: '$', rate: 1, name: 'US dollar' },
  AUD: { symbol: 'A$', rate: 1.5172, name: 'Australian dollar' },
  GBP: { symbol: '£', rate: 0.7665, name: 'British pound' },
  EUR: { symbol: '€', rate: 0.9191, name: 'Euro' },
  SGD: { symbol: 'S$', rate: 1.2926, name: 'Singapore dollar' },
} as const;

export type CurrencyCode = keyof typeof EXCHANGE_RATES;

export const CURRENCY_CODES = Object.keys(EXCHANGE_RATES) as CurrencyCode[];

/** AUD for en-AU. Other locales pick a nearby currency, otherwise USD. */
export function currencyForLocale(locale: string | undefined): CurrencyCode {
  const tag = (locale || '').toLowerCase();
  if (tag.startsWith('en-au')) return 'AUD';
  if (tag.startsWith('en-gb') || tag.startsWith('en-ie')) return 'GBP';
  if (tag.startsWith('en-sg')) return 'SGD';
  if (/^(de|fr|es|it|nl|pt|fi|el|ga|et|lv|lt|sk|sl|mt)(-|$)/.test(tag)) return 'EUR';
  return 'USD';
}

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(EXCHANGE_RATES, value);
}

export function exchangeRateNote(): string {
  const parts = CURRENCY_CODES.filter((code) => code !== 'USD').map(
    (code) => `1 USD ≈ ${EXCHANGE_RATES[code].rate} ${code}`,
  );
  return `Fixed rates on ${EXCHANGE_RATE_LABEL} (${EXCHANGE_RATE_SOURCE}): ${parts.join(', ')}. Not a live exchange rate.`;
}
