import { createHash, timingSafeEqual } from 'node:crypto';
import type { AstroCookies } from 'astro';
import { createServiceClient } from './supabase-admin';
import { roundAud, toAud } from './i18n/money';

/**
 * Hidden test vendors (batch "test-william", created 15 Dec 2026 for William's demo).
 * Their slugs start with this prefix. They are listing_status = 'hidden' and are kept out of
 * the members' directory, inbox and enquiry API. They are only visible through /preview/vendors.
 */
export const TEST_VENDOR_SLUG_PREFIX = 'test-william-';
export const TEST_VENDOR_SLUG_PATTERN = 'test-william-%';
export const TEST_VENDOR_TAG = 'test-william';

export function isTestVendorSlug(slug: string | null | undefined): boolean {
  return typeof slug === 'string' && slug.startsWith(TEST_VENDOR_SLUG_PREFIX);
}

export const PREVIEW_COOKIE = 'viv_test_preview';
const KEY_NOTE_RE = /preview-key-sha256=([0-9a-f]{64})/;
const KEY_RE = /^[A-Za-z0-9_-]{20,200}$/;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * The preview key is never stored in plain text. Its sha256 is kept in the internal
 * source_notes of the test vendors (service role only), so deleting the test vendors
 * also disables the preview. Returns the stored hashes.
 */
async function storedKeyHashes(): Promise<string[]> {
  const admin = createServiceClient();
  if (!admin) return [];
  const { data, error } = await admin
    .from('vendors')
    .select('source_notes')
    .like('slug', TEST_VENDOR_SLUG_PATTERN)
    .eq('listing_status', 'hidden');
  if (error || !data) return [];
  const hashes = new Set<string>();
  for (const row of data as { source_notes: string | null }[]) {
    const m = KEY_NOTE_RE.exec(row.source_notes ?? '');
    if (m) hashes.add(m[1]);
  }
  return [...hashes];
}

function matches(candidate: string, hashes: string[]): boolean {
  if (!KEY_RE.test(candidate)) return false;
  const got = Buffer.from(sha256Hex(candidate), 'hex');
  return hashes.some((h) => {
    const want = Buffer.from(h, 'hex');
    return want.length === got.length && timingSafeEqual(want, got);
  });
}

export type PreviewAccess = 'granted' | 'granted-new-cookie' | 'denied';

/**
 * Grants access when ?key= matches, or when the preview cookie set earlier matches.
 * Nothing here writes data.
 */
export async function checkPreviewAccess(url: URL, cookies: AstroCookies): Promise<PreviewAccess> {
  const hashes = await storedKeyHashes();
  if (hashes.length === 0) return 'denied';
  const fromQuery = url.searchParams.get('key');
  if (fromQuery && matches(fromQuery, hashes)) return 'granted-new-cookie';
  const fromCookie = cookies.get(PREVIEW_COOKIE)?.value;
  if (fromCookie && matches(fromCookie, hashes)) return 'granted';
  return 'denied';
}

export function setPreviewCookie(cookies: AstroCookies, key: string): void {
  cookies.set(PREVIEW_COOKIE, key, {
    path: '/preview',
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export interface PreviewVendor {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  category_key: string | null;
  city: string | null;
  region: string | null;
  description: string | null;
  website: string | null;
  email: string | null;
  instagram: string | null;
  languages: string[] | null;
  english_speaking: boolean | null;
  cities_served: string[] | null;
  claim_status: string | null;
  listing_status: string | null;
  attributes: Record<string, unknown> | null;
}

export const PREVIEW_VENDOR_COLUMNS =
  'id,name,slug,category,category_key,city,region,description,website,email,instagram,languages,english_speaking,cities_served,claim_status,listing_status,attributes';

/** Only hidden test vendors, read with the service role. Never selects source_notes. */
export async function loadTestVendors(): Promise<PreviewVendor[] | null> {
  const admin = createServiceClient();
  if (!admin) return null;
  const { data, error } = await admin
    .from('vendors')
    .select(PREVIEW_VENDOR_COLUMNS)
    .like('slug', TEST_VENDOR_SLUG_PATTERN)
    .eq('listing_status', 'hidden')
    .order('category');
  if (error) return null;
  return (data ?? []) as unknown as PreviewVendor[];
}

export async function loadTestVendor(slug: string): Promise<PreviewVendor | null | undefined> {
  if (!isTestVendorSlug(slug)) return null;
  const admin = createServiceClient();
  if (!admin) return undefined;
  const { data, error } = await admin
    .from('vendors')
    .select(PREVIEW_VENDOR_COLUMNS)
    .eq('slug', slug)
    .like('slug', TEST_VENDOR_SLUG_PATTERN)
    .eq('listing_status', 'hidden')
    .maybeSingle();
  if (error) return undefined;
  return (data as unknown as PreviewVendor | null) ?? null;
}

export interface PreviewDef {
  scope: string;
  field_key: string;
  label: string;
  field_type: string;
  exposure: string;
  options: { value: string; label: string }[] | null;
}

export async function loadDefs(): Promise<PreviewDef[]> {
  const admin = createServiceClient();
  if (!admin) return [];
  const { data } = await admin
    .from('vendor_attribute_defs')
    .select('scope,field_key,label,field_type,exposure,options,sort_order')
    .eq('active', true)
    .order('sort_order');
  return (data ?? []) as unknown as PreviewDef[];
}

export async function loadCategoryLabels(): Promise<Map<string, string>> {
  const admin = createServiceClient();
  const map = new Map<string, string>();
  if (!admin) return map;
  const { data } = await admin.from('vendor_categories').select('key,label').order('sort_order');
  for (const row of (data ?? []) as { key: string; label: string }[]) map.set(row.key, row.label);
  return map;
}

const REGION_LABELS: Record<string, string> = {
  'ho-chi-minh-city': 'Ho Chi Minh City', hanoi: 'Hanoi', 'da-nang': 'Da Nang', 'hoi-an': 'Hoi An', 'nha-trang': 'Nha Trang',
  'phu-quoc': 'Phu Quoc', 'da-lat': 'Da Lat', hue: 'Hue', 'mui-ne': 'Mui Ne', 'ho-tram': 'Ho Tram', 'quy-nhon': 'Quy Nhon',
  'ha-long-bay': 'Ha Long Bay', 'ninh-binh': 'Ninh Binh', 'cam-ranh': 'Cam Ranh', sapa: 'Sa Pa', 'con-dao': 'Con Dao', nationwide: 'Nationwide',
};

/**
 * Couples in Australia always see AUD. Vendors quote in VND by default, so VND (and USD)
 * amounts are converted at the site rate (18,146 VND per AUD) and the quoted amount is kept in brackets.
 */
export function formatPriceForCouples(price: Record<string, unknown>): string {
  const currency = String(price.currency ?? '').toUpperCase();
  const amount = Number(price.amount);
  if (!Number.isFinite(amount)) return '';
  if (currency === 'AUD' || currency === '') return (currency + ' ' + amount.toLocaleString('en-AU')).trim();
  const aud = toAud(amount, currency);
  if (aud === null) return (currency + ' ' + amount.toLocaleString('en-AU')).trim();
  return 'about AUD ' + roundAud(aud).toLocaleString('en-AU') + ' (' + currency + ' ' + amount.toLocaleString('en-AU') + ')';
}

export function humanize(value: string): string {
  if (REGION_LABELS[value]) return REGION_LABELS[value];
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatAttribute(def: PreviewDef | undefined, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    return value
      .map((v) => {
        const opt = def?.options?.find((o) => o.value === String(v));
        return opt ? opt.label : humanize(String(v));
      })
      .join(', ');
  }
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if ('amount' in o) return formatPriceForCouples(o);
    const parts: string[] = [];
    if (o.min !== undefined && o.min !== null) parts.push(String(o.min));
    if (o.max !== undefined && o.max !== null) parts.push(String(o.max));
    return parts.length === 2 ? parts[0] + '–' + parts[1] : parts.join('');
  }
  if (typeof value === 'string') {
    const opt = def?.options?.find((o) => o.value === value);
    return opt ? opt.label : value;
  }
  return String(value);
}

export function startingPrice(vendor: PreviewVendor): string | null {
  const p = vendor.attributes?.price_from;
  if (!p || typeof p !== 'object') return null;
  return formatAttribute(undefined, p);
}
