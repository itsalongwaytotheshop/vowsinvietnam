import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeWebsite } from './website-url';
import { EMAIL_RE, cleanString, isRecord } from './api';
import { TOKEN_PATTERN, sha256Hex } from './crypto';

/**
 * Vendor fields the claim form may show to the token holder. Never add
 * source_urls or source_notes (internal research provenance).
 */
export const CLAIM_VENDOR_COLUMNS = [
  'id',
  'name',
  'category',
  'category_key',
  'city',
  'region',
  'province',
  'description',
  'website',
  'email',
  'phone',
  'whatsapp',
  'instagram',
  'facebook',
  'zalo',
  'cities_served',
  'claim_status',
  'attributes',
].join(',');

export const ATTRIBUTE_DEF_COLUMNS =
  'scope,field_key,label,field_type,exposure,options,unit,min_value,max_value,tier,intake_question,help_text,sort_order';

export interface ClaimVendor {
  id: string;
  name: string;
  category: string | null;
  category_key: string | null;
  city: string | null;
  region: string | null;
  province: string | null;
  description: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  instagram: string | null;
  facebook: string | null;
  zalo: string | null;
  cities_served: string[] | null;
  claim_status: string | null;
  attributes: Record<string, unknown> | null;
}

export interface AttributeOption {
  value: string;
  label: string;
}

export type FieldType =
  | 'boolean'
  | 'single_select'
  | 'multi_select'
  | 'range'
  | 'currency'
  | 'number'
  | 'text'
  | 'url'
  | 'email'
  | 'phone';

export interface AttributeDef {
  scope: string;
  field_key: string;
  label: string;
  field_type: FieldType;
  exposure: 'public_filter' | 'public_display' | 'intake_only';
  options: AttributeOption[] | null;
  unit: string | null;
  min_value: number | null;
  max_value: number | null;
  tier: number;
  intake_question: string | null;
  help_text: string | null;
  sort_order: number;
}

export interface VendorCategory {
  key: string;
  label: string;
  sort_order: number;
}

export type ClaimState = 'ok' | 'invalid' | 'expired' | 'used' | 'unavailable';

export interface ClaimLookup {
  state: ClaimState;
  tokenId?: string;
  vendor?: ClaimVendor;
  categories: VendorCategory[];
  defs: AttributeDef[];
}

/** Common fields the form asks in its own "basics" section, mapped into attributes on submit. */
export const CORE_ATTRIBUTE_KEYS = new Set([
  'english_fluency',
  'service_regions',
  'base_city',
  'price_from',
  'price_currency',
  'whatsapp_number',
  'zalo_id',
  'listing_terms_accepted',
  'consent_to_contact',
]);

export const CURRENCIES = ['AUD', 'VND', 'USD'] as const;

export async function lookupClaim(
  admin: SupabaseClient,
  token: string,
  options: { markOpened?: boolean; withSchema?: boolean } = {},
): Promise<ClaimLookup> {
  const empty = { categories: [] as VendorCategory[], defs: [] as AttributeDef[] };
  if (!TOKEN_PATTERN.test(token)) return { state: 'invalid', ...empty };

  const { data: row, error } = await admin
    .from('vendor_claim_tokens')
    .select('id, vendor_id, purpose, expires_at, first_opened_at, consumed_at, revoked_at')
    .eq('token_hash', sha256Hex(token))
    .maybeSingle();
  if (error) {
    console.error('claim token lookup failed');
    return { state: 'unavailable', ...empty };
  }
  if (!row || row.revoked_at) return { state: 'invalid', ...empty };
  if (row.consumed_at) return { state: 'used', ...empty };
  if (!row.expires_at || new Date(row.expires_at).getTime() <= Date.now()) {
    return { state: 'expired', ...empty };
  }

  const vendorResult = await admin
    .from('vendors')
    .select(CLAIM_VENDOR_COLUMNS)
    .eq('id', row.vendor_id)
    .maybeSingle();
  if (vendorResult.error) {
    console.error('claim vendor lookup failed');
    return { state: 'unavailable', ...empty };
  }
  if (!vendorResult.data) return { state: 'invalid', ...empty };
  const vendor = vendorResult.data as unknown as ClaimVendor;

  if (options.markOpened && !row.first_opened_at) {
    await admin
      .from('vendor_claim_tokens')
      .update({ first_opened_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('first_opened_at', null);
  }

  if (!options.withSchema) return { state: 'ok', tokenId: row.id, vendor, ...empty };

  const [categoryResult, defResult] = await Promise.all([
    admin.from('vendor_categories').select('key, label, sort_order').eq('active', true).order('sort_order'),
    admin
      .from('vendor_attribute_defs')
      .select(ATTRIBUTE_DEF_COLUMNS)
      .eq('active', true)
      .order('sort_order')
      .order('field_key'),
  ]);
  if (categoryResult.error || defResult.error) {
    console.error('claim schema lookup failed');
    return { state: 'unavailable', ...empty };
  }
  return {
    state: 'ok',
    tokenId: row.id,
    vendor,
    categories: (categoryResult.data ?? []) as VendorCategory[],
    defs: (defResult.data ?? []) as unknown as AttributeDef[],
  };
}

/** Category-specific definition wins over the common one, as in validate_vendor_attributes(). */
export function defFor(defs: AttributeDef[], key: string, categoryKey: string | null): AttributeDef | undefined {
  return (
    (categoryKey ? defs.find((def) => def.scope === categoryKey && def.field_key === key) : undefined) ??
    defs.find((def) => def.scope === 'common' && def.field_key === key)
  );
}

export function optionValues(def: AttributeDef | undefined): string[] {
  return (def?.options ?? []).map((option) => option.value);
}

type Coerced = { ok: true; value: unknown } | { ok: false; error: string };

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Coerce one submitted value to the shape validate_vendor_attributes() expects. undefined = skip. */
export function coerceAttribute(def: AttributeDef, raw: unknown): Coerced {
  const label = def.label;
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined };
  const allowed = def.options ? optionValues(def) : null;
  switch (def.field_type) {
    case 'boolean': {
      if (typeof raw === 'boolean') return { ok: true, value: raw };
      if (raw === 'true' || raw === 'yes') return { ok: true, value: true };
      if (raw === 'false' || raw === 'no') return { ok: true, value: false };
      return { ok: false, error: label + ': choose yes or no.' };
    }
    case 'number': {
      const n = toNumber(raw);
      if (n === null) return { ok: false, error: label + ' must be a number.' };
      if ((def.min_value != null && n < def.min_value) || (def.max_value != null && n > def.max_value)) {
        return { ok: false, error: label + ' is out of range.' };
      }
      return { ok: true, value: n };
    }
    case 'text':
    case 'url':
    case 'email':
    case 'phone': {
      const text = cleanString(raw, 2000);
      if (!text) return { ok: true, value: undefined };
      if (def.field_type === 'email' && !EMAIL_RE.test(text)) return { ok: false, error: label + ' must be an email address.' };
      return { ok: true, value: text };
    }
    case 'single_select': {
      if (typeof raw !== 'string') return { ok: false, error: label + ': choose one option.' };
      if (allowed && !allowed.includes(raw)) return { ok: false, error: label + ': that option is not available.' };
      return { ok: true, value: raw };
    }
    case 'multi_select': {
      if (!Array.isArray(raw)) return { ok: false, error: label + ': choose from the list.' };
      const values = [...new Set(raw.filter((item): item is string => typeof item === 'string'))];
      if (allowed && values.some((item) => !allowed.includes(item))) {
        return { ok: false, error: label + ': one of those options is not available.' };
      }
      return { ok: true, value: values.length ? values : undefined };
    }
    case 'range': {
      if (!isRecord(raw)) return { ok: false, error: label + ' needs a minimum and/or maximum.' };
      const out: Record<string, number> = {};
      const min = raw.min === '' || raw.min == null ? null : toNumber(raw.min);
      const max = raw.max === '' || raw.max == null ? null : toNumber(raw.max);
      if ((raw.min !== '' && raw.min != null && min === null) || (raw.max !== '' && raw.max != null && max === null)) {
        return { ok: false, error: label + ' must use numbers.' };
      }
      if (min !== null) out.min = min;
      if (max !== null) out.max = max;
      if (min !== null && max !== null && min > max) return { ok: false, error: label + ': minimum is above maximum.' };
      if ((def.min_value != null && min !== null && min < def.min_value) || (def.max_value != null && max !== null && max > def.max_value)) {
        return { ok: false, error: label + ' is out of range.' };
      }
      return { ok: true, value: Object.keys(out).length ? out : undefined };
    }
    case 'currency': {
      if (!isRecord(raw)) return { ok: false, error: label + ' needs an amount and currency.' };
      const amount = toNumber(raw.amount);
      const currency = typeof raw.currency === 'string' ? raw.currency : '';
      if (amount === null && (raw.amount === '' || raw.amount == null)) return { ok: true, value: undefined };
      if (amount === null || amount < 0) return { ok: false, error: label + ' must be 0 or more.' };
      if (!(CURRENCIES as readonly string[]).includes(currency)) return { ok: false, error: label + ': choose AUD, VND or USD.' };
      return { ok: true, value: { amount, currency } };
    }
    default:
      return { ok: false, error: label + ' has an unknown type.' };
  }
}

export interface ParsedSubmission {
  categoryKey: string;
  attributes: Record<string, unknown>;
  contact: Record<string, unknown>;
  diff: Record<string, { from: unknown; to: unknown }>;
}

const CORE_TEXT_LIMITS: Record<string, number> = {
  name: 200,
  description: 4000,
  email: 254,
  phone: 60,
  whatsapp: 60,
  zalo: 120,
  website: 500,
  instagram: 300,
  facebook: 300,
};

export function parseClaimSubmission(
  body: unknown,
  vendor: ClaimVendor,
  categories: VendorCategory[],
  defs: AttributeDef[],
): { ok: true; value: ParsedSubmission } | { ok: false; error: string } {
  if (!isRecord(body)) return { ok: false, error: 'The form could not be read. Please try again.' };
  const core = isRecord(body.core) ? body.core : {};
  const rawCategory = typeof body.category_key === 'string' ? body.category_key : vendor.category_key ?? '';
  if (!categories.some((category) => category.key === rawCategory)) {
    return { ok: false, error: 'Choose the category that best describes your business.' };
  }
  const categoryKey = rawCategory;

  const text: Record<string, string | null> = {};
  for (const [field, max] of Object.entries(CORE_TEXT_LIMITS)) text[field] = cleanString(core[field], max);
  if (!text.name) return { ok: false, error: 'Business name is required.' };
  if (text.email && !EMAIL_RE.test(text.email)) return { ok: false, error: 'Enter a valid email address.' };
  const website = normalizeWebsite(text.website);
  if (!website.ok) return { ok: false, error: website.error };
  text.website = website.value;
  if (!text.email && !text.whatsapp && !text.phone && !text.zalo) {
    return { ok: false, error: 'Give at least one way for couples to reach you (email, WhatsApp, Zalo or phone).' };
  }

  const regionDef = defFor(defs, 'service_regions', categoryKey);
  const regionValues = optionValues(regionDef);
  const citiesServed = Array.isArray(core.cities_served)
    ? [...new Set(core.cities_served.filter((v): v is string => typeof v === 'string' && regionValues.includes(v)))]
    : [];
  if (citiesServed.length === 0) return { ok: false, error: 'Choose at least one place you work in.' };

  const baseCityDef = defFor(defs, 'base_city', categoryKey);
  const baseCity = typeof core.base_city === 'string' && optionValues(baseCityDef).includes(core.base_city) ? core.base_city : null;

  const fluencyDef = defFor(defs, 'english_fluency', categoryKey);
  const fluency = typeof core.english_fluency === 'string' ? core.english_fluency : '';
  if (!fluency || !optionValues(fluencyDef).includes(fluency)) {
    return { ok: false, error: 'Tell couples how comfortable your main contact is with English.' };
  }

  let price: { amount: number; currency: string } | null = null;
  const amountRaw = core.price_amount;
  if (amountRaw !== undefined && amountRaw !== null && amountRaw !== '') {
    const amount = typeof amountRaw === 'number' ? amountRaw : Number(String(amountRaw).replace(/[,\s]/g, ''));
    const currency = typeof core.price_currency === 'string' ? core.price_currency : '';
    if (!Number.isFinite(amount) || amount < 0 || amount > 1e12) return { ok: false, error: 'Starting price must be a number.' };
    if (!(CURRENCIES as readonly string[]).includes(currency)) return { ok: false, error: 'Choose AUD, VND or USD for your starting price.' };
    price = { amount, currency };
  }

  if (core.listing_terms_accepted !== true) return { ok: false, error: 'Please accept the listing terms to continue.' };
  if (core.consent_to_contact !== true) return { ok: false, error: 'Please confirm couples and Vows in Vietnam may contact you.' };

  const attributes: Record<string, unknown> = {};
  const rawAttributes = isRecord(body.attributes) ? body.attributes : {};
  const keys = Object.keys(rawAttributes);
  if (keys.length > 300) return { ok: false, error: 'Too many fields were sent.' };
  for (const key of keys) {
    if (CORE_ATTRIBUTE_KEYS.has(key)) continue;
    const def = defFor(defs, key, categoryKey);
    if (!def) return { ok: false, error: 'An unknown field was sent (' + key.slice(0, 60) + '). Please refresh the page.' };
    const result = coerceAttribute(def, rawAttributes[key]);
    if (!result.ok) return { ok: false, error: result.error };
    if (result.value !== undefined) attributes[key] = result.value;
  }

  const setCore = (key: string, value: unknown) => {
    if (value === null || value === undefined) return;
    if (defFor(defs, key, categoryKey)) attributes[key] = value;
  };
  setCore('english_fluency', fluency);
  setCore('service_regions', citiesServed);
  setCore('base_city', baseCity);
  setCore('price_from', price);
  setCore('price_currency', price?.currency ?? null);
  setCore('whatsapp_number', text.whatsapp);
  setCore('zalo_id', text.zalo);
  setCore('listing_terms_accepted', true);
  setCore('consent_to_contact', true);

  const contact: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(text)) if (value) contact[key] = value;
  contact.cities_served = citiesServed;
  contact.english_fluency = fluency;
  if (baseCity) contact.base_city = baseCity;
  if (price) contact.starting_price = price;

  const diff: Record<string, { from: unknown; to: unknown }> = {};
  const current: Record<string, unknown> = vendor as unknown as Record<string, unknown>;
  for (const key of Object.keys(CORE_TEXT_LIMITS)) {
    const before = (current[key] as string | null) ?? null;
    const after = text[key] ?? null;
    if (after !== null && after !== before) diff[key] = { from: before, to: after };
  }
  const beforeCities = [...(vendor.cities_served ?? [])].sort().join(',');
  if (beforeCities !== [...citiesServed].sort().join(',')) diff.cities_served = { from: vendor.cities_served, to: citiesServed };
  if (categoryKey !== vendor.category_key) diff.category_key = { from: vendor.category_key, to: categoryKey };

  return { ok: true, value: { categoryKey, attributes, contact, diff } };
}
