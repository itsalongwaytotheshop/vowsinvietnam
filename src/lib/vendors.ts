export const PAGE_SIZE = 24;

/**
 * Columns members may read. `source_urls` and `source_notes` stay in the
 * table for the local import script and are never selected here.
 */
export const PUBLIC_VENDOR_COLUMNS = [
  'id',
  'name',
  'slug',
  'category',
  'subcategory',
  'city',
  'region',
  'province',
  'country',
  'description',
  'services',
  'languages',
  'english_speaking',
  'price_tier',
  'price_notes',
  'website',
  'email',
  'phone',
  'whatsapp',
  'instagram',
  'facebook',
  'address',
  'lat',
  'lng',
  'verified',
  'last_checked',
  'tags',
  'created_at',
  'updated_at',
].join(',');

export interface Vendor {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  subcategory: string | null;
  city: string | null;
  region: string | null;
  province: string | null;
  country: string | null;
  description: string | null;
  services: string[] | null;
  languages: string[] | null;
  english_speaking: boolean | null;
  price_tier: string | null;
  price_notes: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  instagram: string | null;
  facebook: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  verified: boolean | null;
  last_checked: string | null;
  tags: string[] | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface DirectoryFilters {
  q: string;
  category: string;
  location: string;
  price: string;
  english: boolean;
  sort: string;
  page: number;
}

export interface FilterOptions {
  categories: string[];
  cities: string[];
  regions: string[];
  provinces: string[];
  prices: string[];
}

export function blankFilters(searchParams: URLSearchParams): DirectoryFilters {
  const page = Number.parseInt(searchParams.get('page') ?? '1', 10);
  return {
    q: (searchParams.get('q') ?? '').trim().slice(0, 120),
    category: (searchParams.get('category') ?? '').trim().slice(0, 80),
    location: (searchParams.get('location') ?? '').trim().slice(0, 160),
    price: (searchParams.get('price') ?? '').trim().slice(0, 40),
    english: searchParams.get('english') === '1',
    sort: searchParams.get('sort') ?? 'name',
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10000) : 1,
  };
}

export function directoryHref(filters: DirectoryFilters, page = 1): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.location) params.set('location', filters.location);
  if (filters.price) params.set('price', filters.price);
  if (filters.english) params.set('english', '1');
  if (filters.sort && filters.sort !== 'name') params.set('sort', filters.sort);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  return qs ? `/directory?${qs}` : '/directory';
}

export function filtersAreActive(filters: DirectoryFilters): boolean {
  return Boolean(filters.q || filters.category || filters.location || filters.price || filters.english);
}

export function parseLocation(value: string): { kind: 'city' | 'region' | 'province'; name: string } | null {
  if (value.startsWith('city:')) return { kind: 'city', name: value.slice(5) };
  if (value.startsWith('region:')) return { kind: 'region', name: value.slice(7) };
  if (value.startsWith('province:')) return { kind: 'province', name: value.slice(9) };
  return null;
}

/** Strip characters that would break a PostgREST `or` filter. */
export function ilikeTerm(value: string): string | null {
  const cleaned = value.replace(/[%_(),.*\\"]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

export function textList(value: string[] | null | undefined): string[] {
  if (!value) return [];
  return value.map((item) => item.trim()).filter(Boolean);
}

export function excerpt(value: string | null, max = 180): string | null {
  if (!value) return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  const shortened = (lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim();
  return `${shortened}…`;
}

export function placeLine(vendor: Pick<Vendor, 'city' | 'region' | 'province'>): string {
  const parts = [vendor.city, vendor.region, vendor.province]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  return parts.join(', ');
}

export function formatDate(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Australia/Sydney',
  }).format(date);
}

export function externalHref(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function mailtoHref(value: string | null): string | null {
  if (!value) return null;
  const email = value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return `mailto:${email}`;
}

export function telHref(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/[^\d+]/g, '');
  if (cleaned.replace(/\D/g, '').length < 6) return null;
  return `tel:${cleaned}`;
}

export function whatsappHref(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `https://wa.me/${digits}`;
}

export function socialHref(value: string | null, host: 'instagram.com' | 'facebook.com'): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return externalHref(trimmed);
  const handle = trimmed.replace(/^@/, '').replace(/^\/+/, '');
  if (!handle || /[^\w./-]/.test(handle)) return null;
  return `https://${host}/${handle}`;
}

export function mapHref(lat: number | null, lng: number | null): string | null {
  if (lat == null || lng == null) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
}

export function sortedUnique(values: Array<string | null | undefined>): string[] {
  const set = new Set<string>();
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) set.add(trimmed);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'en'));
}
