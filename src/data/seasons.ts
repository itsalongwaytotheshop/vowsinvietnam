import { DESTINATION_SLUGS, type DestinationSlug } from '../config';

export type Season = 'peak' | 'shoulder' | 'quiet';

/**
 * Relative cost of the place. 1 is a typical central-coast town (Hoi An).
 * Islands and flagship resort coasts sit higher. Quieter towns sit lower.
 */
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

export const MONTHS = [
  { value: 1, name: 'January' },
  { value: 2, name: 'February' },
  { value: 3, name: 'March' },
  { value: 4, name: 'April' },
  { value: 5, name: 'May' },
  { value: 6, name: 'June' },
  { value: 7, name: 'July' },
  { value: 8, name: 'August' },
  { value: 9, name: 'September' },
  { value: 10, name: 'October' },
  { value: 11, name: 'November' },
  { value: 12, name: 'December' },
] as const;

/** Twelve letters, January to December. P peak, S shoulder, Q quiet. */
const SEASON_PATTERN: Record<DestinationSlug, string> = {
  // Central coast: dry from about February, hot midsummer, wet October–November.
  'hoi-an': 'SPPPPSSSQQQS',
  'da-nang': 'SPPPPSSSQQQS',
  // Hue is wetter, and floods from September through December.
  hue: 'QPPPSQQSQQQQ',
  'quy-nhon': 'QSPPPPSSQQQQ',
  'nha-trang': 'PPPPSSSSQQQS',
  'cam-ranh': 'PPPPSSSSQQQS',
  // South: dry from about November or December through April.
  'phu-quoc': 'PPPSQQQQQQSP',
  'mui-ne': 'PPPSQQQQQQSP',
  'ho-tram': 'PPPPSQQQQQSP',
  'ho-chi-minh-city': 'PPPPSQQQQQSP',
  'con-dao': 'SPPPSQQQQQSS',
  // North: clearest in autumn. Winter is cool. Early summer storms.
  hanoi: 'QQSSQQQQPPPQ',
  'ha-long-bay': 'QQSSQQQQPPPS',
  'ninh-binh': 'QQSSQQQQSPPQ',
  // Sapa: green terraces in spring, rice in September–October, hard rain in midsummer.
  sapa: 'QQPPPQQSPPSQ',
  // Da Lat is mild. December to March is the drier stretch.
  'da-lat': 'PPPSSQQQQQSP',
};

function patternToSeasons(pattern: string): Season[] {
  if (pattern.length !== 12) throw new Error(`Season pattern must be 12 letters: ${pattern}`);
  return pattern.split('').map((char) => {
    if (char === 'P') return 'peak';
    if (char === 'S') return 'shoulder';
    if (char === 'Q') return 'quiet';
    throw new Error(`Unknown season letter ${char}`);
  });
}

export const SEASONS: Record<DestinationSlug, Season[]> = Object.fromEntries(
  DESTINATION_SLUGS.map((slug) => [slug, patternToSeasons(SEASON_PATTERN[slug])]),
) as Record<DestinationSlug, Season[]>;

export function monthName(month: number): string {
  return MONTHS.find((item) => item.value === month)?.name ?? 'March';
}

export function monthNumber(value: string): number | undefined {
  const named = MONTHS.find((item) => item.name.toLowerCase() === value.trim().toLowerCase());
  if (named) return named.value;
  const asNumber = Number(value);
  if (Number.isInteger(asNumber) && asNumber >= 1 && asNumber <= 12) return asNumber;
  return undefined;
}

export function seasonFor(destination: DestinationSlug, month: number): Season {
  const index = Math.min(12, Math.max(1, Math.round(month))) - 1;
  return SEASONS[destination][index] ?? 'shoulder';
}

export function seasonSentence(destinationName: string, month: number, season: Season): string {
  const when = `${monthName(month)} in ${destinationName}`;
  if (season === 'peak') {
    return `${when} is peak season: the months that book first. Hotel lines are a little higher.`;
  }
  if (season === 'quiet') {
    return `${when} is a quieter month. Hotel lines are a little lower, and a covered backup plan matters.`;
  }
  return `${when} is a shoulder month. Hotel lines use the baseline.`;
}
