import { CURRENCIES, type CurrencyCode, type DestinationSlug } from '../config';

export type Season = 'peak' | 'shoulder' | 'quiet';
export type VenueTier = 'boutique' | 'resort' | 'luxury';
export type FlightRegion = 'southeast-asia' | 'australia-nz' | 'europe' | 'americas' | 'other';

export interface EstimateInput {
  guests: number;
  destination: DestinationSlug;
  season: Season;
  tier: VenueTier;
  nights: number;
  photography: boolean;
  florals: boolean;
  catering: boolean;
  entertainment: boolean;
  planner: boolean;
  accommodation: boolean;
  flights: boolean;
  welcomeDinner: boolean;
  flightRegion: FlightRegion;
}

export interface EstimateLine {
  id: string;
  label: string;
  low: number;
  high: number;
}

export interface Estimate {
  lines: EstimateLine[];
  low: number;
  high: number;
  perGuestLow: number;
  perGuestHigh: number;
}

/**
 * Indicative USD model for a Vietnam destination wedding.
 * Anchored to published 2026 ranges (intimate celebrations often discussed
 * around USD 9,000–18,000, resort weddings for 60–80 guests around
 * USD 22,000–45,000, with luxury multi-day events well above that).
 * Not a quote. Guest flights and guest hotel rooms are excluded unless toggled
 * for the couple only.
 */

const TIERS: Record<
  VenueTier,
  {
    venue: [number, number];
    catering: [number, number];
    photo: [number, number];
    florals: [number, number];
    entertainment: [number, number];
    planner: [number, number];
    room: [number, number];
  }
> = {
  boutique: {
    venue: [2500, 6500],
    catering: [32, 60],
    photo: [1400, 2800],
    florals: [800, 2200],
    entertainment: [350, 1000],
    planner: [1200, 2400],
    room: [90, 190],
  },
  resort: {
    venue: [5500, 15000],
    catering: [55, 95],
    photo: [2200, 5200],
    florals: [2200, 6500],
    entertainment: [800, 2500],
    planner: [1800, 4200],
    room: [220, 480],
  },
  luxury: {
    venue: [15000, 42000],
    catering: [100, 180],
    photo: [4000, 9000],
    florals: [5500, 15000],
    entertainment: [2000, 6000],
    planner: [3200, 7500],
    room: [480, 1200],
  },
};

/** Relative cost of the place, 1 = a typical central-coast resort town. */
export const DESTINATION_FACTOR: Record<DestinationSlug, number> = {
  'hoi-an': 1,
  'da-nang': 1.04,
  hue: 0.92,
  'phu-quoc': 1.18,
  'nha-trang': 1.05,
  'cam-ranh': 1.1,
  'quy-nhon': 0.9,
  'mui-ne': 0.88,
  'ho-tram': 1.14,
  'con-dao': 1.28,
  'ho-chi-minh-city': 1.06,
  hanoi: 1.02,
  'ha-long-bay': 1.24,
  'ninh-binh': 0.9,
  sapa: 0.96,
  'da-lat': 0.92,
};

const SEASON_FACTOR: Record<Season, number> = {
  peak: 1.12,
  shoulder: 1,
  quiet: 0.9,
};

const FLIGHTS: Record<FlightRegion, [number, number]> = {
  'southeast-asia': [400, 900],
  'australia-nz': [800, 1700],
  europe: [1200, 2400],
  americas: [1400, 2800],
  other: [1000, 2200],
};

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function round10(n: number) {
  return Math.round(n / 10) * 10;
}

function pair(low: number, high: number, factor: number): [number, number] {
  return [round10(low * factor), round10(high * factor)];
}

export function estimateWedding(input: EstimateInput): Estimate {
  const guests = clamp(Math.round(input.guests) || 2, 2, 200);
  const nights = clamp(Math.round(input.nights) || 0, 0, 7);
  const tier = TIERS[input.tier];
  const place = DESTINATION_FACTOR[input.destination] ?? 1;
  const season = SEASON_FACTOR[input.season] ?? 1;
  const factor = place * season;
  const decorScale = 1 + Math.max(0, guests - 30) * 0.01;
  const venueScale = 1 + Math.max(0, guests - 40) * 0.004;

  const lines: EstimateLine[] = [];

  const push = (id: string, label: string, low: number, high: number, extra = 1) => {
    const [l, h] = pair(low * extra, high * extra, factor);
    if (h <= 0) return;
    lines.push({ id, label, low: l, high: Math.max(h, l) });
  };

  // Resorts commonly add service charge and VAT. Fold a modest allowance into venue and catering.
  push(
    'venue',
    'Venue and basic setup',
    tier.venue[0] * 1.05,
    tier.venue[1] * 1.12,
    venueScale,
  );

  if (input.catering) {
    push(
      'catering',
      'Food and drink',
      tier.catering[0] * guests * 1.05,
      tier.catering[1] * guests * 1.12,
    );
  }

  if (input.welcomeDinner) {
    const perLow = input.catering ? tier.catering[0] * 0.6 : 40;
    const perHigh = input.catering ? tier.catering[1] * 0.6 : 75;
    push('welcome', 'Welcome dinner', perLow * guests, perHigh * guests);
  }

  if (input.photography) {
    push('photo', 'Photography and film', tier.photo[0], tier.photo[1]);
  }

  if (input.florals) {
    push('florals', 'Flowers and styling', tier.florals[0], tier.florals[1], decorScale);
  }

  if (input.entertainment) {
    push('entertainment', 'Music and entertainment', tier.entertainment[0], tier.entertainment[1]);
  }

  if (input.planner) {
    push('planner', 'Local planner', tier.planner[0], tier.planner[1]);
  }

  if (input.accommodation && nights > 0) {
    push('stay', `Couple's room, ${nights} night${nights === 1 ? '' : 's'}`, tier.room[0] * nights, tier.room[1] * nights);
  }

  if (input.flights) {
    const [low, high] = FLIGHTS[input.flightRegion];
    // Flights are not really priced by Vietnamese venue season; still show them in USD.
    lines.push({
      id: 'flights',
      label: 'Flights for the couple (rough)',
      low: round10(low),
      high: round10(high),
    });
  }

  const low = lines.reduce((sum, line) => sum + line.low, 0);
  const high = lines.reduce((sum, line) => sum + line.high, 0);

  return {
    lines,
    low,
    high,
    perGuestLow: round10(low / guests),
    perGuestHigh: round10(high / guests),
  };
}

export function convertFromUsd(amountUsd: number, currency: CurrencyCode) {
  const rate = CURRENCIES[currency].rate;
  return Math.round((amountUsd * rate) / 50) * 50;
}

export function formatMoney(amountUsd: number, currency: CurrencyCode) {
  const { symbol } = CURRENCIES[currency];
  const value = convertFromUsd(amountUsd, currency);
  return `${symbol}${value.toLocaleString('en-US')}`;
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
