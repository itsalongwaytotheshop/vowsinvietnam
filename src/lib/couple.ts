import { EMAIL_RE, cleanString, isRecord } from './api';

export interface Option {
  value: string;
  label: string;
}

/** Same slugs as the vendor service_regions attribute, so briefs and vendors line up. */
export const REGION_OPTIONS: Option[] = [
  { value: 'hoi-an', label: 'Hoi An' },
  { value: 'da-nang', label: 'Da Nang' },
  { value: 'hue', label: 'Hue' },
  { value: 'quy-nhon', label: 'Quy Nhon' },
  { value: 'nha-trang', label: 'Nha Trang' },
  { value: 'cam-ranh', label: 'Cam Ranh' },
  { value: 'da-lat', label: 'Da Lat' },
  { value: 'phu-quoc', label: 'Phu Quoc' },
  { value: 'ho-chi-minh-city', label: 'Ho Chi Minh City' },
  { value: 'ho-tram', label: 'Ho Tram / Vung Tau' },
  { value: 'mui-ne', label: 'Mui Ne / Phan Thiet' },
  { value: 'con-dao', label: 'Con Dao' },
  { value: 'hanoi', label: 'Hanoi' },
  { value: 'ha-long-bay', label: 'Ha Long Bay' },
  { value: 'ninh-binh', label: 'Ninh Binh' },
  { value: 'sapa', label: 'Sapa' },
  { value: 'undecided', label: 'Not sure yet' },
];

/** vendor_categories keys. */
export const CATEGORY_OPTIONS: Option[] = [
  { value: 'venues', label: 'Venues' },
  { value: 'planners', label: 'Wedding planners' },
  { value: 'photographers', label: 'Photographers' },
  { value: 'videographers', label: 'Videographers' },
  { value: 'florists', label: 'Florists' },
  { value: 'hair_makeup', label: 'Hair & makeup' },
  { value: 'celebrants_mcs', label: 'Celebrants, officiants & MCs' },
  { value: 'catering', label: 'Catering & bars' },
  { value: 'music', label: 'Music, DJs & bands' },
  { value: 'dresses_tailors', label: 'Dresses & tailors' },
  { value: 'cakes', label: 'Cakes & desserts' },
  { value: 'transport', label: 'Wedding transport' },
  { value: 'decor_lighting', label: 'Decor, lighting & sound hire' },
  { value: 'stationery_favours', label: 'Stationery & favours' },
  { value: 'entertainment_extras', label: 'Photo booth, fireworks & entertainment' },
  { value: 'legal_registration', label: 'Legal & registration services' },
];

export const STYLE_OPTIONS: Option[] = [
  { value: 'beach', label: 'Beach' },
  { value: 'resort', label: 'Resort' },
  { value: 'private_villa', label: 'Private villa' },
  { value: 'garden', label: 'Garden' },
  { value: 'heritage', label: 'Heritage / old town' },
  { value: 'rooftop_city', label: 'Rooftop / city' },
  { value: 'mountain', label: 'Mountain / rice terraces' },
  { value: 'cruise', label: 'Boat or cruise' },
  { value: 'vietnamese_traditions', label: 'Vietnamese traditions' },
  { value: 'modern', label: 'Modern' },
  { value: 'rustic', label: 'Rustic' },
  { value: 'luxe', label: 'Luxe' },
  { value: 'intimate', label: 'Intimate' },
  { value: 'party', label: 'Big party' },
  { value: 'elopement', label: 'Elopement' },
];

export const FLEXIBILITY_OPTIONS: Option[] = [
  { value: 'fixed', label: 'Our date is fixed' },
  { value: 'within_month', label: 'Flexible within the month' },
  { value: 'within_season', label: 'Flexible within the season' },
  { value: 'open', label: 'Wide open' },
];

export const SEASON_OPTIONS: Option[] = [
  { value: 'jan_mar', label: 'January to March' },
  { value: 'apr_jun', label: 'April to June' },
  { value: 'jul_sep', label: 'July to September' },
  { value: 'oct_dec', label: 'October to December' },
  { value: 'unsure', label: 'Not sure yet' },
];

export const CEREMONY_OPTIONS: Option[] = [
  { value: 'symbolic', label: 'Symbolic ceremony (marry legally at home)' },
  { value: 'legal', label: 'Legal ceremony in Vietnam' },
  { value: 'both', label: 'Both / not sure yet' },
];

export const COUPLE_PROFILE_COLUMNS = [
  'id',
  'partner_names',
  'contact_email',
  'phone',
  'date_from',
  'date_to',
  'date_flexibility',
  'season',
  'regions',
  'guest_count',
  'guests_from_au',
  'budget_aud_min',
  'budget_aud_max',
  'ceremony_type',
  'style_tags',
  'notes',
  'booked_categories',
  'consent_share_brief',
  'updated_at',
].join(',');

export interface CoupleProfile {
  id: string;
  partner_names: string | null;
  contact_email: string | null;
  phone: string | null;
  date_from: string | null;
  date_to: string | null;
  date_flexibility: string | null;
  season: string | null;
  regions: string[] | null;
  guest_count: number | null;
  guests_from_au: number | null;
  budget_aud_min: number | null;
  budget_aud_max: number | null;
  ceremony_type: 'symbolic' | 'legal' | 'both' | null;
  style_tags: string[] | null;
  notes: string | null;
  booked_categories: string[] | null;
  consent_share_brief: boolean;
  updated_at: string | null;
}

export type BriefRow = Omit<CoupleProfile, 'id' | 'updated_at'>;

export function labelFor(options: Option[], value: string | null | undefined): string {
  if (!value) return '';
  return options.find((option) => option.value === value)?.label ?? value;
}

function pickList(value: unknown, options: Option[]): string[] | null {
  if (!Array.isArray(value)) return null;
  const allowed = new Set(options.map((option) => option.value));
  const list = [...new Set(value.filter((item): item is string => typeof item === 'string' && allowed.has(item)))];
  return list.length ? list : null;
}

function pickOne(value: unknown, options: Option[]): string | null {
  return typeof value === 'string' && options.some((option) => option.value === value) ? value : null;
}

function pickInt(value: unknown, max: number): number | null | 'bad' {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[,\s$]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > max) return 'bad';
  return Math.round(n);
}

function pickDate(value: unknown): string | null | 'bad' {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'bad';
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return 'bad';
  return value;
}

export function parseBrief(body: unknown): { ok: true; row: BriefRow } | { ok: false; error: string } {
  if (!isRecord(body)) return { ok: false, error: 'The form could not be read.' };
  const contactEmail = cleanString(body.contact_email, 254);
  if (contactEmail && !EMAIL_RE.test(contactEmail)) return { ok: false, error: 'Enter a valid contact email.' };

  const dateFrom = pickDate(body.date_from);
  const dateTo = pickDate(body.date_to);
  if (dateFrom === 'bad' || dateTo === 'bad') return { ok: false, error: 'Use real dates for your date range.' };
  if (dateFrom && dateTo && dateTo < dateFrom) return { ok: false, error: 'The end of your date range is before the start.' };

  const guestCount = pickInt(body.guest_count, 5000);
  const guestsFromAu = pickInt(body.guests_from_au, 5000);
  const budgetMin = pickInt(body.budget_aud_min, 10_000_000);
  const budgetMax = pickInt(body.budget_aud_max, 10_000_000);
  if (guestCount === 'bad' || guestsFromAu === 'bad') return { ok: false, error: 'Guest numbers must be whole numbers.' };
  if (budgetMin === 'bad' || budgetMax === 'bad') return { ok: false, error: 'Budget must be a number in AUD.' };
  if (guestCount !== null && guestsFromAu !== null && guestsFromAu > guestCount) {
    return { ok: false, error: 'Guests from Australia cannot be more than the total guest count.' };
  }
  if (budgetMin !== null && budgetMax !== null && budgetMin > budgetMax) {
    return { ok: false, error: 'Your minimum budget is above your maximum.' };
  }

  const ceremony = pickOne(body.ceremony_type, CEREMONY_OPTIONS) as BriefRow['ceremony_type'];

  return {
    ok: true,
    row: {
      partner_names: cleanString(body.partner_names, 200),
      contact_email: contactEmail,
      phone: cleanString(body.phone, 60),
      date_from: dateFrom,
      date_to: dateTo,
      date_flexibility: pickOne(body.date_flexibility, FLEXIBILITY_OPTIONS),
      season: pickOne(body.season, SEASON_OPTIONS),
      regions: pickList(body.regions, REGION_OPTIONS),
      guest_count: guestCount,
      guests_from_au: guestsFromAu,
      budget_aud_min: budgetMin,
      budget_aud_max: budgetMax,
      ceremony_type: ceremony,
      style_tags: pickList(body.style_tags, STYLE_OPTIONS),
      notes: cleanString(body.notes, 4000),
      booked_categories: pickList(body.booked_categories, CATEGORY_OPTIONS),
      consent_share_brief: body.consent_share_brief === true,
    },
  };
}

function formatShortDate(value: string): string {
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

const aud = (n: number) => 'A$' + n.toLocaleString('en-AU');

/** Lines a vendor sees. Never includes the couple's email or phone (replies go through the relay). */
export function briefSummaryLines(profile: Partial<CoupleProfile>): string[] {
  const lines: string[] = [];
  if (profile.date_from || profile.date_to) {
    const range = [profile.date_from, profile.date_to].filter(Boolean).map((d) => formatShortDate(d as string)).join(' to ');
    lines.push('Dates: ' + range + (profile.date_flexibility ? ' (' + labelFor(FLEXIBILITY_OPTIONS, profile.date_flexibility).toLowerCase() + ')' : ''));
  } else if (profile.season) {
    lines.push('Timing: ' + labelFor(SEASON_OPTIONS, profile.season));
  }
  if (profile.regions?.length) lines.push('Where: ' + profile.regions.map((r) => labelFor(REGION_OPTIONS, r)).join(', '));
  if (profile.guest_count != null) {
    lines.push('Guests: about ' + profile.guest_count + (profile.guests_from_au != null ? ' (' + profile.guests_from_au + ' travelling from Australia)' : ''));
  }
  if (profile.budget_aud_min != null || profile.budget_aud_max != null) {
    const parts = [profile.budget_aud_min, profile.budget_aud_max].filter((n): n is number => n != null).map(aud);
    lines.push('Overall budget: ' + parts.join(' to '));
  }
  if (profile.ceremony_type) lines.push('Ceremony: ' + labelFor(CEREMONY_OPTIONS, profile.ceremony_type));
  if (profile.style_tags?.length) lines.push('Style: ' + profile.style_tags.map((s) => labelFor(STYLE_OPTIONS, s)).join(', '));
  if (profile.booked_categories?.length) {
    lines.push('Already booked: ' + profile.booked_categories.map((c) => labelFor(CATEGORY_OPTIONS, c)).join(', '));
  }
  return lines;
}

/** Stored on enquiry_threads.brief_snapshot. Contact details stay out of it. */
export function briefSnapshot(profile: CoupleProfile): Record<string, unknown> {
  return {
    partner_names: profile.partner_names,
    date_from: profile.date_from,
    date_to: profile.date_to,
    date_flexibility: profile.date_flexibility,
    season: profile.season,
    regions: profile.regions,
    guest_count: profile.guest_count,
    guests_from_au: profile.guests_from_au,
    budget_aud_min: profile.budget_aud_min,
    budget_aud_max: profile.budget_aud_max,
    ceremony_type: profile.ceremony_type,
    style_tags: profile.style_tags,
    booked_categories: profile.booked_categories,
    notes: profile.consent_share_brief ? profile.notes : null,
    consent_share_brief: profile.consent_share_brief,
    captured_at: new Date().toISOString(),
  };
}

export function defaultEnquiryMessage(profile: CoupleProfile | null, vendorName: string): string {
  const names = profile?.partner_names?.trim();
  const opener = 'Hi ' + vendorName + ',\n\n' + (names ? 'We are ' + names + ' and we are' : 'We are') + ' planning a wedding in Vietnam';
  const where = profile?.regions?.filter((r) => r !== 'undecided').map((r) => labelFor(REGION_OPTIONS, r));
  const place = where?.length ? ' in ' + where.join(' or ') : '';
  return (
    opener + place + '. Could you let us know your availability for our dates, your starting prices, and what is included?\n\nThank you!'
  );
}
