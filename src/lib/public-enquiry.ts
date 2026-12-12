/**
 * The /enquire destination dropdown submits option values (destination slugs, "not-sure", "other").
 * Store the human-readable label instead. Anything else (e.g. older submissions sending names) is kept as-is.
 */
const DESTINATION_LABELS: Record<string, string> = {
  'hoi-an': 'Hoi An',
  'da-nang': 'Da Nang',
  hue: 'Hue',
  'quy-nhon': 'Quy Nhon',
  'nha-trang': 'Nha Trang',
  'cam-ranh': 'Cam Ranh',
  'da-lat': 'Da Lat',
  'phu-quoc': 'Phu Quoc',
  'mui-ne': 'Mui Ne',
  'ho-tram': 'Ho Tram',
  'con-dao': 'Con Dao',
  'ho-chi-minh-city': 'Ho Chi Minh City',
  hanoi: 'Hanoi',
  'ha-long-bay': 'Ha Long Bay',
  'ninh-binh': 'Ninh Binh',
  sapa: 'Sapa',
  'not-sure': 'Not sure yet',
  other: 'Multiple destinations / Other',
};

function destinationLabel(value: string): string {
  return DESTINATION_LABELS[value.trim().toLowerCase()] ?? value;
}

export const ENQUIRY_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface PublicEnquiryRow {
  name: string;
  partner_name: string | null;
  email: string;
  phone: string | null;
  country: string;
  destinations: string[];
  wedding_date: string | null;
  guests: string | null;
  budget: string | null;
  ceremony_style: string | null;
  message: string | null;
  calculator_summary: string | null;
  consent: true;
  source_url: string | null;
}

export type PublicEnquiryResult =
  | { ok: true; row: PublicEnquiryRow; spam: false }
  | { ok: true; spam: true }
  | { ok: false; status: number; error: string; field?: string };

function text(value: unknown, max: number, multiline = false): string | null {
  if (value == null) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const pattern = multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g;
  const cleaned = String(value).replace(pattern, '').trim();
  return cleaned ? cleaned.slice(0, max) : null;
}

export function validatePublicEnquiry(body: unknown): PublicEnquiryResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'Please check the form and try again.' };
  }
  const record = body as Record<string, unknown>;

  const honeypot = record._gotcha ?? record.company_website;
  if (typeof honeypot === 'string' && honeypot.trim()) return { ok: true, spam: true };

  const name = text(record.name, 200);
  if (!name) return { ok: false, status: 422, error: 'Please add your name.', field: 'name' };

  const email = typeof record.email === 'string' ? record.email.trim().toLowerCase() : '';
  if (!email) return { ok: false, status: 422, error: 'Please add your email address.', field: 'email' };
  if (email.length > 320 || !ENQUIRY_EMAIL.test(email)) {
    return { ok: false, status: 422, error: 'That email address doesn’t look right. Please check it.', field: 'email' };
  }

  const country = text(record.country, 120);
  if (!country) return { ok: false, status: 422, error: 'Please tell us which country you are travelling from.', field: 'country' };

  const consent = record.consent === true || record.consent === 'true' || (typeof record.consent === 'string' && record.consent.trim() !== '');
  if (!consent) {
    return { ok: false, status: 422, error: 'Please agree to be contacted so a planner can reply.', field: 'consent' };
  }

  const rawDestinations = Array.isArray(record.destinations)
    ? record.destinations
    : typeof record.destinations === 'string'
      ? [record.destinations]
      : [];
  const destinations = rawDestinations
    .map((value) => text(value, 80))
    .filter((value): value is string => Boolean(value))
    .map(destinationLabel)
    .slice(0, 30);

  return {
    ok: true,
    spam: false,
    row: {
      name,
      partner_name: text(record.partner_name, 200),
      email,
      phone: text(record.phone, 60),
      country,
      destinations,
      wedding_date: text(record.wedding_date, 120),
      guests: text(record.guests, 60),
      budget: text(record.budget, 60),
      ceremony_style: text(record.ceremony_style, 120),
      message: text(record.message, 5000, true),
      calculator_summary: text(record.calculator_estimate ?? record.calculator_summary, 4000, true),
      consent: true,
      source_url: text(record.source_url, 1000),
    },
  };
}
