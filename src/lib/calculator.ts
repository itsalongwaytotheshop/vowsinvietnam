import type { DestinationSlug } from '../config';
import { DESTINATION_SLUGS } from '../config';
import {
  CURRENCY_CODES,
  EXCHANGE_RATES,
  isCurrencyCode,
  type CurrencyCode,
} from '../data/exchange-rates';
import {
  HOTEL_TAX_RATE,
  PRICE_BOOK,
  lineBadge,
  priceLineById,
  type PriceLine,
} from '../data/price-book';
import { DEFAULT_PRESET_ID, PRESETS, presetById, type Level } from '../data/presets';
import {
  DESTINATION_FACTOR,
  SEASONS,
  monthName,
  seasonFor,
  seasonSentence,
  type Season,
} from '../data/seasons';

/**
 * Displayed band around a single Budget / Mid / Premium point: about plus or minus 15%.
 * See docs/calculator-research/price-book-notes.md.
 */
export const RANGE_FRACTION = 0.15;

/** Shown wherever a wedding total appears. */
export const EXCLUSIONS_NOTE = 'Event and vendor costs only. Excludes flights and accommodation.';

export const GUEST_MIN = 2;
export const GUEST_MAX = 200;
export const QUOTE_MAX_USD = 2_000_000;

export type { CurrencyCode, Level, Season };

export interface LineChoice {
  id: string;
  enabled: boolean;
  level: Level;
  /** Whole-line total in USD. Omit when the visitor has not typed a quote. */
  quoteUsd?: number;
}

export interface CalculatorInput {
  guests: number;
  destination: DestinationSlug;
  month: number;
  preset: string;
  currency: CurrencyCode;
  includeTax: boolean;
  lines: LineChoice[];
}

export interface PricedLine {
  id: string;
  label: string;
  badge: string;
  level: Level;
  enabled: boolean;
  quoted: boolean;
  pointUsd: number;
  lowUsd: number;
  highUsd: number;
}

export interface Estimate {
  season: Season;
  seasonText: string;
  lines: PricedLine[];
  /** Sum of the point estimates, before the ± band. */
  pointUsd: number;
  lowUsd: number;
  highUsd: number;
  perGuestPointUsd: number;
  perGuestLowUsd: number;
  perGuestHighUsd: number;
  /** Hotel tax inside the point total. Zero when the toggle is off. */
  taxInPointUsd: number;
  /** Extra dollars if ++ were switched on. Zero when it is already on. */
  taxIfEnabledUsd: number;
  /** Point minus the same setup priced as a shoulder month. */
  seasonDeltaUsd: number;
  /** Point minus the same setup priced at the Hoi An factor of 1. */
  placeDeltaUsd: number;
  perExtraGuestUsd: number;
  largest?: { label: string; pointUsd: number; share: number };
  second?: { label: string; pointUsd: number; share: number };
  input: CalculatorInput;
}

interface PricePatch {
  guests?: number;
  seasonFactor?: (line: PriceLine, season: Season) => number;
  place?: number;
  includeTax?: boolean;
}

const SEASON_FACTOR: Record<Season, number> = {
  peak: 1.08,
  shoulder: 1,
  quiet: 0.92,
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundUsd(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 100) return Math.round(value);
  return Math.round(value / 10) * 10;
}

function isLevel(value: unknown): value is Level {
  return value === 'budget' || value === 'mid' || value === 'premium';
}

function isDestination(value: unknown): value is DestinationSlug {
  return typeof value === 'string' && (DESTINATION_SLUGS as readonly string[]).includes(value);
}

function levelAmount(line: PriceLine, level: Level) {
  if (level === 'budget') return line.low;
  if (level === 'premium') return line.high;
  return line.typical;
}

function defaultChoice(id: string, presetId: string): LineChoice {
  const preset = presetById(presetId);
  const fromPreset = preset.lines[id];
  if (fromPreset) return { id, enabled: fromPreset.enabled, level: fromPreset.level };
  return { id, enabled: false, level: 'mid' };
}

export function normalizeInput(raw: {
  guests?: unknown;
  destination?: unknown;
  month?: unknown;
  preset?: unknown;
  currency?: unknown;
  includeTax?: unknown;
  lines?: unknown;
}): CalculatorInput {
  const guests = clamp(Math.round(Number(raw.guests) || 40), GUEST_MIN, GUEST_MAX);
  const destination = isDestination(raw.destination) ? raw.destination : 'hoi-an';
  const monthNumber = Number(raw.month);
  const month = clamp(Number.isFinite(monthNumber) ? Math.round(monthNumber) : 3, 1, 12);
  const preset = presetById(typeof raw.preset === 'string' ? raw.preset : DEFAULT_PRESET_ID).id;
  const currency = typeof raw.currency === 'string' && isCurrencyCode(raw.currency) ? raw.currency : 'USD';
  const includeTax = raw.includeTax === true;
  const incoming = new Map<string, LineChoice>();
  if (Array.isArray(raw.lines)) {
    for (const item of raw.lines) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      if (typeof record.id !== 'string' || !priceLineById(record.id) || !isLevel(record.level)) continue;
      let quoteUsd: number | undefined;
      if (typeof record.quoteUsd === 'number' && Number.isFinite(record.quoteUsd) && record.quoteUsd >= 0) {
        quoteUsd = Math.min(QUOTE_MAX_USD, record.quoteUsd);
      }
      incoming.set(record.id, {
        id: record.id,
        enabled: record.enabled === true,
        level: record.level,
        quoteUsd,
      });
    }
  }
  const lines = PRICE_BOOK.map((line) => incoming.get(line.id) ?? defaultChoice(line.id, preset));
  return { guests, destination, month, preset, currency, includeTax, lines };
}

function seasonMultiplier(line: PriceLine, season: Season) {
  if (!line.seasonSensitive) return 1;
  return SEASON_FACTOR[season];
}

function placeMultiplier(line: PriceLine, place: number) {
  if (line.place === 'full') return place;
  return 1 + (place - 1) * 0.45;
}

function pointFor(line: PriceLine, choice: LineChoice, input: CalculatorInput, patch: PricePatch = {}) {
  if (!choice.enabled) return 0;
  if (choice.quoteUsd != null) return roundUsd(choice.quoteUsd);
  const guests = patch.guests ?? input.guests;
  let amount = levelAmount(line, choice.level);
  if (line.unit === 'per-guest') amount *= guests;
  if (line.unit === 'per-event' && line.guestScale) {
    const extra = Math.max(0, guests - line.guestScale.after);
    amount *= 1 + extra * line.guestScale.perGuest;
  }
  const place = patch.place ?? DESTINATION_FACTOR[input.destination] ?? 1;
  amount *= placeMultiplier(line, place);
  const season = seasonFor(input.destination, input.month);
  const seasonFn = patch.seasonFactor ?? seasonMultiplier;
  amount *= seasonFn(line, season);
  const tax = patch.includeTax ?? input.includeTax;
  if (tax && line.taxable) amount *= 1 + HOTEL_TAX_RATE;
  return roundUsd(amount);
}

function band(point: number, quoted: boolean) {
  if (quoted || point <= 0) return { low: point, high: point };
  const low = roundUsd(point * (1 - RANGE_FRACTION));
  const high = Math.max(low, roundUsd(point * (1 + RANGE_FRACTION)));
  return { low, high };
}

function sumPoints(input: CalculatorInput, patch?: PricePatch) {
  return input.lines.reduce((sum, choice) => {
    const line = priceLineById(choice.id);
    if (!line) return sum;
    return sum + pointFor(line, choice, input, patch);
  }, 0);
}

function perGuest(amount: number, guests: number) {
  if (guests <= 0) return 0;
  return Math.round(amount / guests);
}

export function estimateWedding(raw: Parameters<typeof normalizeInput>[0]): Estimate {
  const input = normalizeInput(raw);
  const season = seasonFor(input.destination, input.month);
  const priced: PricedLine[] = [];

  for (const choice of input.lines) {
    const line = priceLineById(choice.id);
    if (!line || !choice.enabled) continue;
    const quoted = choice.quoteUsd != null;
    const pointUsd = pointFor(line, choice, input);
    if (pointUsd <= 0 && !quoted) continue;
    const { low, high } = band(pointUsd, quoted);
    priced.push({
      id: line.id,
      label: line.label,
      badge: lineBadge(line),
      level: choice.level,
      enabled: true,
      quoted,
      pointUsd,
      lowUsd: low,
      highUsd: high,
    });
  }

  const pointUsd = priced.reduce((sum, line) => sum + line.pointUsd, 0);
  const lowUsd = priced.reduce((sum, line) => sum + line.lowUsd, 0);
  const highUsd = priced.reduce((sum, line) => sum + line.highUsd, 0);
  const untaxed = sumPoints(input, { includeTax: false });
  const taxed = sumPoints(input, { includeTax: true });
  const shoulder = sumPoints(input, { seasonFactor: () => 1 });
  const baselinePlace = sumPoints(input, { place: 1 });
  const guestCompare = input.guests >= GUEST_MAX ? input.guests - 1 : input.guests + 1;
  const otherGuests = sumPoints(input, { guests: guestCompare });
  const perExtraGuestUsd = Math.abs(otherGuests - pointUsd);
  const ranked = [...priced].sort((a, b) => b.pointUsd - a.pointUsd);
  const share = (amount: number) => (pointUsd > 0 ? amount / pointUsd : 0);

  return {
    season,
    seasonText: '',
    lines: priced,
    pointUsd,
    lowUsd,
    highUsd,
    perGuestPointUsd: perGuest(pointUsd, input.guests),
    perGuestLowUsd: perGuest(lowUsd, input.guests),
    perGuestHighUsd: perGuest(highUsd, input.guests),
    taxInPointUsd: input.includeTax ? Math.max(0, pointUsd - untaxed) : 0,
    taxIfEnabledUsd: input.includeTax ? 0 : Math.max(0, taxed - pointUsd),
    seasonDeltaUsd: pointUsd - shoulder,
    placeDeltaUsd: pointUsd - baselinePlace,
    perExtraGuestUsd,
    largest: ranked[0]
      ? { label: ranked[0].label, pointUsd: ranked[0].pointUsd, share: share(ranked[0].pointUsd) }
      : undefined,
    second: ranked[1]
      ? { label: ranked[1].label, pointUsd: ranked[1].pointUsd, share: share(ranked[1].pointUsd) }
      : undefined,
    input,
  };
}

export function destinationNameFallback(slug: string) {
  return slug
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/** The season sentence needs the display name, which the estimate does not store. */
export function seasonTextFor(destinationName: string, input: CalculatorInput) {
  return seasonSentence(destinationName, input.month, seasonFor(input.destination, input.month));
}

export function convertFromUsd(amountUsd: number, currency: CurrencyCode) {
  const value = amountUsd * EXCHANGE_RATES[currency].rate;
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 250) return Math.round(value);
  return Math.round(value / 10) * 10;
}

export function formatMoney(amountUsd: number, currency: CurrencyCode) {
  const { symbol } = EXCHANGE_RATES[currency];
  return `${symbol}${convertFromUsd(amountUsd, currency).toLocaleString('en-US')}`;
}

export function formatRange(lowUsd: number, highUsd: number, currency: CurrencyCode) {
  const low = formatMoney(lowUsd, currency);
  const high = formatMoney(highUsd, currency);
  if (low === high) return low;
  return `${low} – ${high}`;
}

export function budgetRangeKey(lowUsd: number, highUsd: number) {
  const mid = (lowUsd + highUsd) / 2;
  if (mid < 15000) return 'under-15k';
  if (mid < 30000) return '15k-30k';
  if (mid < 50000) return '30k-50k';
  if (mid < 80000) return '50k-80k';
  return '80k-plus';
}

export function guestRangeKey(guests: number) {
  if (guests <= 10) return '2-10';
  if (guests <= 30) return '11-30';
  if (guests <= 50) return '31-50';
  if (guests <= 80) return '51-80';
  if (guests <= 120) return '81-120';
  return '120-plus';
}

export function encodeItems(lines: LineChoice[]) {
  return lines
    .map((line) => {
      const base = `${line.id}:${line.level}:${line.enabled ? '1' : '0'}`;
      if (line.quoteUsd == null) return base;
      return `${base}:q${Math.round(line.quoteUsd)}`;
    })
    .join(',');
}

export function decodeItems(value: string | null): LineChoice[] | null {
  if (!value) return null;
  const choices: LineChoice[] = [];
  for (const part of value.split(',')) {
    if (!part) continue;
    const [id, level, flag, quote] = part.split(':');
    if (!id || !priceLineById(id) || !isLevel(level)) continue;
    if (flag !== '0' && flag !== '1') continue;
    let quoteUsd: number | undefined;
    if (quote?.startsWith('q')) {
      const amount = Number(quote.slice(1));
      if (Number.isFinite(amount) && amount >= 0 && amount <= QUOTE_MAX_USD) quoteUsd = amount;
    }
    choices.push({ id, level, enabled: flag === '1', quoteUsd });
  }
  return choices.length ? choices : null;
}

export function storedEstimate(estimate: Estimate) {
  const { input } = estimate;
  return {
    inputs: {
      guests: input.guests,
      destination: input.destination,
      month: input.month,
      monthName: monthName(input.month),
      preset: input.preset,
      includeTax: input.includeTax,
      lines: input.lines.map((line) => ({
        id: line.id,
        enabled: line.enabled,
        level: line.level,
        quoteUsd: line.quoteUsd ?? null,
      })),
    },
    totals: {
      pointUsd: estimate.pointUsd,
      lowUsd: estimate.lowUsd,
      highUsd: estimate.highUsd,
      perGuestPointUsd: estimate.perGuestPointUsd,
      perGuestLowUsd: estimate.perGuestLowUsd,
      perGuestHighUsd: estimate.perGuestHighUsd,
      rangeFraction: RANGE_FRACTION,
      currency: input.currency,
    },
    currency: input.currency,
  };
}

export function enquireSearch(estimate: Estimate, destinationName: string) {
  const { input } = estimate;
  const preset = presetById(input.preset);
  const lines = estimate.lines
    .map((line) => `${line.label} (${line.quoted ? 'your quote' : line.level})`)
    .join(', ');
  const params = new URLSearchParams({
    destination: input.destination,
    guests: String(input.guests),
    month: monthName(input.month),
    style: preset.ceremonyStyle,
    preset: preset.name,
    season: estimate.season,
    currency: input.currency,
    budgetMin: String(estimate.lowUsd),
    budgetMax: String(estimate.highUsd),
    tax: input.includeTax ? 'included, approximate 15%' : 'not included',
    lines: lines.slice(0, 700),
  });
  params.set('destinationName', destinationName);
  return `/enquire?${params.toString()}`;
}

export { CURRENCY_CODES, monthName, seasonFor };

/**
 * The three reference tiers used on destination pages, in llms.txt and in
 * the blog. Each one is a calculator preset, so the tables match /calculator.
 */
export const TIERS = [
  { id: 'local', label: 'Budget / local', presetId: 'local' },
  { id: 'resort', label: 'Mid / resort', presetId: 'resort' },
  { id: 'luxury', label: 'Luxury / five-star', presetId: 'luxury' },
] as const;
export type TierId = (typeof TIERS)[number]['id'];
export const TIER_GUESTS = [20, 40, 60, 100] as const;

/** First shoulder month for a place, so reference tables use baseline prices. */
export function referenceMonth(destination: DestinationSlug): number {
  const index = SEASONS[destination].indexOf('shoulder');
  return index >= 0 ? index + 1 : 6;
}

export interface TierCell {
  tier: TierId;
  presetId: string;
  pointUsd: number;
  lowUsd: number;
  highUsd: number;
  calculatorUrl: string;
}

export interface TierRow {
  guests: number;
  cells: TierCell[];
}

export function tierEstimate(
  tier: TierId,
  guests: number,
  destination: DestinationSlug,
  month: number = referenceMonth(destination),
): TierCell {
  const presetId = TIERS.find((item) => item.id === tier)!.presetId;
  const estimate = estimateWedding({ guests, destination, month, preset: presetId, currency: 'USD', includeTax: false });
  const params = new URLSearchParams({ destination, guests: String(guests), month: String(month), preset: presetId });
  return {
    tier,
    presetId,
    pointUsd: estimate.pointUsd,
    lowUsd: estimate.lowUsd,
    highUsd: estimate.highUsd,
    calculatorUrl: '/calculator?' + params.toString(),
  };
}

export function tierTable(destination: DestinationSlug, month: number = referenceMonth(destination)): TierRow[] {
  return TIER_GUESTS.map((guests) => ({
    guests,
    cells: TIERS.map((tier) => tierEstimate(tier.id, guests, destination, month)),
  }));
}

/** Rounded to the nearest 100, for prose such as Linh's guidance and FAQs. */
export function roundHundred(amount: number) {
  return Math.round(amount / 100) * 100;
}

function assertCalculatorData() {
  const ids = PRICE_BOOK.map((line) => line.id);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate price-book id');
  // Wedding totals are event and vendor costs only. Never add travel or accommodation lines.
  for (const line of PRICE_BOOK) {
    if (/flight|airfare|accommodation|hotel|room|stay|lodging/i.test(line.id + ' ' + line.label)) {
      throw new Error('Price book must exclude flights and accommodation: ' + line.id);
    }
  }
  for (const preset of PRESETS) {
    // Welcome dinner and farewell brunch are optional add-ons, never on by default.
    if (preset.lines.welcome?.enabled || preset.lines.brunch?.enabled) {
      throw new Error(preset.id + ' must leave the welcome dinner and farewell brunch off by default');
    }
    for (const id of ids) {
      if (!preset.lines[id]) throw new Error(`${preset.id} is missing ${id}`);
    }
    for (const id of Object.keys(preset.lines)) {
      if (!ids.includes(id)) throw new Error(`${preset.id} has unknown line ${id}`);
    }
  }
  for (const slug of DESTINATION_SLUGS) {
    if (SEASONS[slug]?.length !== 12) throw new Error(`Season map for ${slug} is incomplete`);
    if (typeof DESTINATION_FACTOR[slug] !== 'number') throw new Error(`Missing destination factor for ${slug}`);
    if (!SEASONS[slug].includes('shoulder')) throw new Error('No shoulder month for ' + slug);
  }
}

assertCalculatorData();
