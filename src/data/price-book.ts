/**
 * Vietnam wedding price book, in US dollars, dated 10 December 2026.
 * low / typical / high are the Budget / Mid / Premium points before
 * destination, season, guest scaling and tax. They are not a quote range.
 * How each figure was chosen: docs/calculator-research/price-book-notes.md
 */

export type PriceUnit = 'per-event' | 'per-guest' | 'per-night';
export type SourceKind = 'estimate' | 'published-vendor' | 'venue';
export type PlaceSensitivity = 'full' | 'mild';

export interface PriceLine {
  id: string;
  label: string;
  description: string;
  unit: PriceUnit;
  low: number;
  typical: number;
  high: number;
  sourceKind: SourceKind;
  /** A URL, or the word estimate when there is no published source. */
  sourceUrl: string;
  venueName?: string;
  date: string;
  /** Hotel lines that are often quoted “++”. */
  taxable: boolean;
  seasonSensitive: boolean;
  place: PlaceSensitivity;
  /** Extra fraction of a per-event base for each guest above `after`. */
  guestScale?: { after: number; perGuest: number };
  plannerNote?: boolean;
}

export const PRICE_BOOK_DATE = '2026-12-10';
export const PRICE_BOOK_DATE_LABEL = '10 December 2026';

/** Approximate hotel add-on: 5% service + 10% VAT. */
export const HOTEL_TAX_RATE = 0.15;

export const PRICE_BOOK: PriceLine[] = [
  {
    id: 'venue',
    label: 'Venue and ceremony setup',
    description: 'The ceremony place and a basic setup. The figure grows a little once the guest list passes 50.',
    unit: 'per-event',
    low: 2200,
    typical: 5000,
    high: 12000,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
    guestScale: { after: 50, perGuest: 0.005 },
  },
  {
    id: 'food',
    label: 'Dinner',
    description: 'A wedding dinner, as a total for every guest, not a per-person quote box.',
    unit: 'per-guest',
    low: 55,
    typical: 90,
    high: 155,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'drinks',
    label: 'Drinks',
    description: 'A drinks package for the celebration. Imported wine sits toward Premium.',
    unit: 'per-guest',
    low: 18,
    typical: 40,
    high: 85,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'photo',
    label: 'Photography and film',
    description: 'A local photographer. Film is included at Premium.',
    unit: 'per-event',
    low: 1000,
    typical: 2400,
    high: 5800,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
    guestScale: { after: 80, perGuest: 0.003 },
  },
  {
    id: 'flowers',
    label: 'Flowers and styling',
    description: 'Local flowers and styling. Imported blooms sit at Premium.',
    unit: 'per-event',
    low: 550,
    typical: 1800,
    high: 6000,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'full',
    guestScale: { after: 30, perGuest: 0.008 },
  },
  {
    id: 'music',
    label: 'Music and entertainment',
    description: 'A DJ, a small band, or traditional musicians.',
    unit: 'per-event',
    low: 300,
    typical: 1000,
    high: 3000,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
  },
  {
    id: 'celebrant',
    label: 'English-speaking celebrant',
    description: 'A celebrant for a symbolic ceremony.',
    unit: 'per-event',
    low: 200,
    typical: 450,
    high: 1000,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
  },
  {
    id: 'hair',
    label: 'Hair and makeup for the couple',
    description: 'Hair and makeup for the couple, not the whole wedding party.',
    unit: 'per-event',
    low: 80,
    typical: 220,
    high: 550,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
  },
  {
    id: 'welcome',
    label: 'Welcome dinner',
    description: 'A welcome meal before the wedding day. Leave it off for a one-day celebration.',
    unit: 'per-guest',
    low: 20,
    typical: 40,
    high: 70,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'brunch',
    label: 'Farewell brunch',
    description: 'A farewell brunch the next morning.',
    unit: 'per-guest',
    low: 12,
    typical: 24,
    high: 45,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'transfers',
    label: 'Guest transfers on the wedding day',
    description: 'Coaches or cars for guests on the wedding day.',
    unit: 'per-guest',
    low: 6,
    typical: 15,
    high: 32,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
  },
  {
    id: 'stay',
    label: 'Couple’s room',
    description: 'The couple’s room only, per night you choose above this line.',
    unit: 'per-night',
    low: 70,
    typical: 180,
    high: 420,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'planner',
    label: 'Planner fee',
    description: 'An allowance for an English-speaking planner in Vietnam.',
    unit: 'per-event',
    low: 1200,
    typical: 2800,
    high: 6500,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
    guestScale: { after: 60, perGuest: 0.004 },
    plannerNote: true,
  },
];

export function priceLineById(id: string): PriceLine | undefined {
  return PRICE_BOOK.find((line) => line.id === id);
}

export function lineBadge(line: PriceLine): string {
  if (line.sourceKind === 'venue' && line.venueName) {
    return `From ${line.venueName}'s published price`;
  }
  if (line.sourceKind === 'published-vendor') return 'From published vendor prices';
  return 'Our estimate';
}
