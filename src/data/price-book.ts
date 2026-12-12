/**
 * Wedding-only prices: event and vendor costs. Flights and accommodation
 * (the couple's and the guests') are deliberately NOT in this book.
 * Vietnam wedding price book, in US dollars, recalibrated 13 December 2026
 * against published Vietnam venue packages (69 priced Vietnam venues on
 * My Overseas Wedding) and published resort and local vendor rates.
 * low / typical / high are the Budget / Mid / Premium points before
 * destination, season, guest scaling and tax. They are not a quote range.
 * How each figure was chosen: docs/calculator-research/price-book-notes.md
 */

export type PriceUnit = 'per-event' | 'per-guest';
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

export const PRICE_BOOK_DATE = '2026-12-13';
export const PRICE_BOOK_DATE_LABEL = '13 December 2026';

/** Venue benchmarks */
const MOW = 'https://www.myoverseaswedding.com/wedding-destinations/vietnam/';
const BLISS = 'https://blisshoian.com/wedding/lanterns-and-tides/';
const HOI_AN_PHOTOGRAPHER = 'https://hoianphotographer.com/services/';
const CELEBRANT = 'https://www.weddingcelebrantvietnam.com/wedding';
const BLISS_40 = 'https://blisshoian.com/news/hoi-an-wedding-for-40-guests/';

/** Approximate hotel add-on: 5% service + 10% VAT. */
export const HOTEL_TAX_RATE = 0.15;

export const PRICE_BOOK: PriceLine[] = [
  {
    id: 'venue',
    label: 'Venue and ceremony setup',
    description: 'The ceremony place, basic decor, sound and the venue\'s own coordinator. Resorts typically charge a fixed fee of about USD 2,700–3,400 before food and drink. Grows a little once the guest list passes 50.',
    unit: 'per-event',
    low: 1200,
    typical: 2800,
    high: 9000,
    sourceKind: 'published-vendor',
    sourceUrl: MOW,
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
    guestScale: { after: 50, perGuest: 0.005 },
  },
  {
    id: 'food',
    label: 'Dinner',
    description: 'A wedding dinner, as a total for every guest. Mid is the median published resort dinner menu in Vietnam (about USD 50 a head).',
    unit: 'per-guest',
    low: 25,
    typical: 50,
    high: 100,
    sourceKind: 'published-vendor',
    sourceUrl: MOW,
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'drinks',
    label: 'Drinks',
    description: 'A three-hour drinks package. Imported wine and spirits sit toward Premium.',
    unit: 'per-guest',
    low: 17,
    typical: 38,
    high: 85,
    sourceKind: 'published-vendor',
    sourceUrl: MOW,
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'photo',
    label: 'Photography and film',
    description: 'A local photographer for five to six hours. Premium adds a second shooter and film.',
    unit: 'per-event',
    low: 400,
    typical: 700,
    high: 2200,
    sourceKind: 'published-vendor',
    sourceUrl: HOI_AN_PHOTOGRAPHER,
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
    guestScale: { after: 80, perGuest: 0.003 },
  },
  {
    id: 'flowers',
    label: 'Flowers and extra styling',
    description: 'Bouquets and styling beyond what the venue includes. Much of the basic decor is usually bundled in the venue fee.',
    unit: 'per-event',
    low: 150,
    typical: 500,
    high: 1500,
    sourceKind: 'estimate',
    sourceUrl: 'estimate',
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'full',
    guestScale: { after: 40, perGuest: 0.008 },
  },
  {
    id: 'music',
    label: 'Music and entertainment',
    description: 'Sound and a playlist, a DJ, or a small live band.',
    unit: 'per-event',
    low: 250,
    typical: 450,
    high: 1500,
    sourceKind: 'published-vendor',
    sourceUrl: MOW,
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
    low: 420,
    typical: 420,
    high: 800,
    sourceKind: 'published-vendor',
    sourceUrl: CELEBRANT,
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
  },
  {
    id: 'hair',
    label: 'Hair and makeup',
    description: 'Hair and makeup for the bride (or the couple), not the whole wedding party.',
    unit: 'per-event',
    low: 100,
    typical: 245,
    high: 400,
    sourceKind: 'published-vendor',
    sourceUrl: MOW,
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
  },
  {
    id: 'welcome',
    label: 'Welcome dinner (optional)',
    description: 'An optional welcome meal before the wedding day. Off by default.',
    unit: 'per-guest',
    low: 15,
    typical: 25,
    high: 45,
    sourceKind: 'published-vendor',
    sourceUrl: BLISS_40,
    date: PRICE_BOOK_DATE,
    taxable: true,
    seasonSensitive: true,
    place: 'full',
  },
  {
    id: 'brunch',
    label: 'Farewell brunch (optional)',
    description: 'An optional farewell brunch the next morning. Off by default.',
    unit: 'per-guest',
    low: 10,
    typical: 18,
    high: 35,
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
    description: 'Vans or a coach for guests on the wedding day.',
    unit: 'per-guest',
    low: 3,
    typical: 6,
    high: 15,
    sourceKind: 'published-vendor',
    sourceUrl: BLISS_40,
    date: PRICE_BOOK_DATE,
    taxable: false,
    seasonSensitive: false,
    place: 'mild',
  },
  {
    id: 'planner',
    label: 'Independent planner',
    description: 'Resort weddings usually include the venue coordinator at no charge, so Budget is USD 0. Mid and Premium are an allowance for an independent English-speaking planner.',
    unit: 'per-event',
    low: 0,
    typical: 1200,
    high: 3000,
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
