/**
 * Unified couple lead profile (public.wedding_lead_profiles).
 *
 * One row per couple, fed by Linh (WhatsApp / SMS), the /enquire form and the /calculator,
 * so William, a planner, or an AI can recall the whole brief in one query.
 * Service role only. Self-contained (no project imports) so node --test can load it directly.
 */

export type PlanningMode = 'full_planner' | 'diy_self_book' | 'hybrid' | 'undecided';
export type SourceChannel = 'whatsapp' | 'sms' | 'web_enquire' | 'calculator';
export type HandoffStatus = 'collecting' | 'ready_for_handoff' | 'handed_off' | 'archived';

export const PLANNING_MODES: readonly PlanningMode[] = ['full_planner', 'diy_self_book', 'hybrid', 'undecided'];
const SOURCE_CHANNELS: readonly SourceChannel[] = ['whatsapp', 'sms', 'web_enquire', 'calculator'];

export interface LeadProfileInput {
  source_channel: SourceChannel;
  phone?: string | null;
  email?: string | null;
  couple_names?: string | null;
  origin_country?: string | null;
  preferred_destination?: string | null;
  approximate_date?: string | null;
  guest_count?: number | string | null;
  budget_range?: string | null;
  currency?: string | null;
  planning_mode?: string | null;
  ceremony_type?: string | null;
  notes?: string | null;
  planner_summary?: string | null;
  whatsapp_contact_id?: string | null;
  profile_json?: Record<string, unknown> | null;
}

export interface LeadProfileRow {
  id: string;
  phone: string | null;
  email: string | null;
  couple_names: string | null;
  origin_country: string | null;
  preferred_destination: string | null;
  approximate_date: string | null;
  guest_count: number | null;
  budget_range: string | null;
  currency: string | null;
  planning_mode: PlanningMode;
  ceremony_type: string | null;
  notes: string | null;
  planner_summary: string | null;
  source_channels: string[];
  whatsapp_contact_id: string | null;
  handoff_status: HandoffStatus;
  profile_json: Record<string, unknown>;
}

/** Service-role REST access. `fetch` is injectable for tests. */
export interface LeadProfileClient {
  url: string;
  serviceKey: string;
  fetch?: typeof fetch;
}

export type UpsertResult =
  | { ok: true; id: string; created: boolean; handoff_status: HandoffStatus }
  | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NOTES_MAX = 8000;

export function leadProfileClient(
  env: (name: string) => string | undefined,
): LeadProfileClient | null {
  const url = env('SUPABASE_URL') || env('PUBLIC_SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return null;
  return { url: url.replace(/\/$/, ''), serviceKey };
}

function clean(value: unknown, max: number): string | null {
  if (value == null) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return text ? text.slice(0, max) : null;
}

export function normalizePhone(value: unknown): string | null {
  const text = clean(value, 60);
  if (!text) return null;
  const stripped = text.replace(/^whatsapp:/i, '');
  const hasPlus = stripped.startsWith('+') || stripped.startsWith('00');
  let digits = stripped.replace(/\D/g, '');
  if (stripped.startsWith('00')) digits = digits.slice(2);
  // Australian local mobile (04xx xxx xxx) is the most common non-E.164 entry here.
  if (!hasPlus && /^04\d{8}$/.test(digits)) digits = `61${digits.slice(1)}`;
  else if (!hasPlus) return null;
  if (!/^[1-9]\d{6,14}$/.test(digits)) return null;
  return `+${digits}`;
}

export function normalizeEmail(value: unknown): string | null {
  const text = clean(value, 320)?.toLowerCase() ?? null;
  return text && EMAIL.test(text) ? text : null;
}

/** Maps free text or form values to a planning mode. Returns null when nothing usable was given. */
export function normalizePlanningMode(value: unknown): PlanningMode | null {
  const text = clean(value, 200)?.toLowerCase();
  if (!text) return null;
  if ((PLANNING_MODES as readonly string[]).includes(text)) return text as PlanningMode;
  if (/(mix|both|hybrid|bit of each|combination|partial)/.test(text)) return 'hybrid';
  if (/(diy|ourselves|myself|self[- ]?book|own vendors|do it our|build it|self[- ]?plan)/.test(text)) return 'diy_self_book';
  if (/(planner|handle everything|full service|full-service|take care of everything)/.test(text)) return 'full_planner';
  if (/(not sure|unsure|undecided|don.?t know|no idea|maybe)/.test(text)) return 'undecided';
  return null;
}

/** "51-80" -> 51, "about 60 people" -> 60, "120-plus" -> 120. */
export function parseGuestCount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 && value <= 5000 ? Math.round(value) : null;
  const text = clean(value, 80);
  if (!text) return null;
  const match = text.replace(/,/g, '').match(/\d+/);
  if (!match) return null;
  const count = Number(match[0]);
  return count >= 0 && count <= 5000 ? count : null;
}

function appendNotes(existing: string | null, incoming: string | null): string | null {
  if (!incoming) return existing;
  if (!existing) return incoming.slice(0, NOTES_MAX);
  if (existing.toLowerCase().includes(incoming.toLowerCase())) return existing;
  return `${existing}\n${incoming}`.slice(0, NOTES_MAX);
}

export function isReadyForHandoff(row: Partial<LeadProfileRow>): boolean {
  const contact = Boolean(row.email || row.phone);
  return (
    contact &&
    Boolean(row.couple_names) &&
    Boolean(row.preferred_destination) &&
    Boolean(row.approximate_date) &&
    (row.guest_count != null || Boolean(row.budget_range))
  );
}

/**
 * Pure merge: returns the column values to write. New non-empty values win; empty input
 * never clears stored data. Notes append. source_channels and profile_json merge.
 * handoff_status moves collecting -> ready_for_handoff when the core fields are present and
 * never moves back from handed_off or archived.
 */
export function mergeLeadProfile(
  existing: LeadProfileRow | null,
  input: LeadProfileInput,
  options: { skipEmail?: boolean; skipPhone?: boolean } = {},
): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  const set = (key: keyof LeadProfileRow, value: unknown) => {
    if (value == null || value === '') return;
    if (existing && existing[key] === value) return;
    next[key] = value;
  };

  if (!options.skipPhone && !existing?.phone) set('phone', normalizePhone(input.phone));
  if (!options.skipEmail) set('email', normalizeEmail(input.email));
  set('couple_names', clean(input.couple_names, 300));
  set('origin_country', clean(input.origin_country, 200));
  set('preferred_destination', clean(input.preferred_destination, 300));
  set('approximate_date', clean(input.approximate_date, 120));
  set('guest_count', parseGuestCount(input.guest_count));
  set('budget_range', clean(input.budget_range, 120));
  set('currency', clean(input.currency, 10)?.toUpperCase() ?? null);
  set('ceremony_type', clean(input.ceremony_type, 200));
  set('planner_summary', clean(input.planner_summary, 2000));

  const mode = normalizePlanningMode(input.planning_mode);
  if (mode && (mode !== 'undecided' || !existing || existing.planning_mode === 'undecided')) set('planning_mode', mode);

  const notes = appendNotes(existing?.notes ?? null, clean(input.notes, 2000));
  if (notes !== (existing?.notes ?? null)) next.notes = notes;

  if (input.whatsapp_contact_id && UUID.test(input.whatsapp_contact_id) && !existing?.whatsapp_contact_id) {
    next.whatsapp_contact_id = input.whatsapp_contact_id;
  }

  const channels = new Set(existing?.source_channels ?? []);
  const sizeBefore = channels.size;
  if ((SOURCE_CHANNELS as readonly string[]).includes(input.source_channel)) channels.add(input.source_channel);
  if (!existing || channels.size !== sizeBefore) next.source_channels = [...channels];

  if (input.profile_json && Object.keys(input.profile_json).length > 0) {
    next.profile_json = { ...(existing?.profile_json ?? {}), ...input.profile_json };
  }

  const status = existing?.handoff_status ?? 'collecting';
  if (status === 'collecting') {
    const merged = { ...(existing ?? {}), ...next } as Partial<LeadProfileRow>;
    if (isReadyForHandoff(merged)) next.handoff_status = 'ready_for_handoff';
  }
  return next;
}

function headers(client: LeadProfileClient, prefer?: string): Record<string, string> {
  const result: Record<string, string> = {
    apikey: client.serviceKey,
    Authorization: `Bearer ${client.serviceKey}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (prefer) result.Prefer = prefer;
  return result;
}

const SELECT =
  'id,phone,email,couple_names,origin_country,preferred_destination,approximate_date,guest_count,budget_range,currency,planning_mode,ceremony_type,notes,planner_summary,source_channels,whatsapp_contact_id,handoff_status,profile_json';

/** Find profiles matching a phone and/or email (at most one each, thanks to the unique indexes). */
export async function findLeadProfiles(
  client: LeadProfileClient,
  match: { phone?: string | null; email?: string | null },
): Promise<LeadProfileRow[]> {
  const phone = normalizePhone(match.phone);
  const email = normalizeEmail(match.email);
  const filters: string[] = [];
  if (phone) filters.push(`phone.eq."${phone}"`);
  if (email) filters.push(`email.eq."${email.replace(/"/g, '')}"`);
  if (filters.length === 0) return [];
  const doFetch = client.fetch ?? fetch;
  const response = await doFetch(
    `${client.url}/rest/v1/wedding_lead_profiles?select=${SELECT}&or=${encodeURIComponent(`(${filters.join(',')})`)}&limit=2`,
    { method: 'GET', headers: headers(client) },
  );
  if (!response.ok) throw new Error(`lead-profile-select-${response.status}`);
  const rows = (await response.json()) as unknown;
  return Array.isArray(rows) ? (rows as LeadProfileRow[]) : [];
}

/**
 * Merge a touchpoint into the couple's profile, matching by phone or email.
 * Never throws: callers treat this as fail-soft.
 */
export async function upsertWeddingLeadProfile(
  client: LeadProfileClient | null,
  input: LeadProfileInput,
): Promise<UpsertResult> {
  if (!client) return { ok: false, error: 'unconfigured' };
  const phone = normalizePhone(input.phone);
  const email = normalizeEmail(input.email);
  if (!phone && !email) return { ok: false, error: 'no-contact' };
  const doFetch = client.fetch ?? fetch;

  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const rows = await findLeadProfiles(client, { phone, email });
      const byPhone = phone ? rows.find((row) => row.phone === phone) : undefined;
      const byEmail = email ? rows.find((row) => row.email === email) : undefined;
      const existing = byPhone ?? byEmail ?? null;
      // If the email already belongs to a different profile, don't move it (unique index).
      const skipEmail = Boolean(byPhone && byEmail && byPhone.id !== byEmail.id);
      const patch = mergeLeadProfile(existing, { ...input, phone, email }, { skipEmail });

      if (existing) {
        if (Object.keys(patch).length === 0) {
          return { ok: true, id: existing.id, created: false, handoff_status: existing.handoff_status };
        }
        const response = await doFetch(
          `${client.url}/rest/v1/wedding_lead_profiles?id=eq.${existing.id}`,
          { method: 'PATCH', headers: headers(client, 'return=minimal'), body: JSON.stringify(patch) },
        );
        if (!response.ok) return { ok: false, error: `update-${response.status}` };
        return {
          ok: true,
          id: existing.id,
          created: false,
          handoff_status: (patch.handoff_status as HandoffStatus | undefined) ?? existing.handoff_status,
        };
      }

      const response = await doFetch(`${client.url}/rest/v1/wedding_lead_profiles?select=id,handoff_status`, {
        method: 'POST',
        headers: headers(client, 'return=representation'),
        body: JSON.stringify(patch),
      });
      if (response.status === 409 && attempt === 0) continue; // raced another touchpoint; merge into it
      if (!response.ok) return { ok: false, error: `insert-${response.status}` };
      const inserted = (await response.json()) as { id?: string; handoff_status?: HandoffStatus }[];
      return {
        ok: true,
        id: inserted?.[0]?.id ?? '',
        created: true,
        handoff_status: inserted?.[0]?.handoff_status ?? 'collecting',
      };
    }
    return { ok: false, error: 'conflict' };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'error' };
  }
}
