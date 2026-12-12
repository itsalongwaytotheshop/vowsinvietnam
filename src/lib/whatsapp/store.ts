import { serverEnv } from './env';
import type { AssistantTurn, HistoryMessage, MessageChannel } from './prompt';

export interface WhatsappContact {
  id: string;
  phone: string;
  profile_name: string | null;
  name: string | null;
  email: string | null;
  wedding_date: string | null;
  destination: string | null;
  guest_count: string | null;
  budget: string | null;
  status: string;
  handoff: boolean;
}

/** Every Supabase call on the reply path is bounded so a slow database can't stall a reply. */
export const STORE_TIMEOUT_MS = 2_500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function config(): { url: string; key: string } | null {
  const url = serverEnv('SUPABASE_URL')?.replace(/\/$/, '');
  const key = serverEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  return { url, key };
}

async function rest(
  path: string,
  init: { method: string; prefer?: string; body?: string; range?: string },
): Promise<Response> {
  const cfg = config();
  if (!cfg) throw new Error('supabase-unconfigured');
  const headers: Record<string, string> = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    Accept: 'application/json',
  };
  if (init.prefer) headers.Prefer = init.prefer;
  if (init.range) headers.Range = init.range;
  if (init.body) headers['Content-Type'] = 'application/json';
  return fetch(`${cfg.url}/rest/v1/${path}`, {
    method: init.method,
    headers,
    body: init.body,
    signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
  });
}

export async function upsertContact(input: {
  phoneHash: string;
  phone: string;
  profileName: string;
  channel: MessageChannel;
}): Promise<WhatsappContact | null> {
  if (!config()) return null;
  const body: Record<string, string> = {
    phone_hash: input.phoneHash,
    phone: input.phone,
    channel: input.channel,
    updated_at: new Date().toISOString(),
  };
  if (input.profileName) body.profile_name = input.profileName;

  try {
    const response = await rest('whatsapp_contacts?on_conflict=phone_hash', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      console.error('whatsapp contact upsert failed', response.status);
      return null;
    }
    const rows = (await response.json()) as unknown;
    return Array.isArray(rows) ? asContact(rows[0]) : null;
  } catch (error) {
    console.error('whatsapp contact upsert failed', error instanceof Error ? error.message : 'error');
    return null;
  }
}

export async function insertInbound(input: {
  contactId: string;
  body: string;
  twilioSid: string;
  channel: MessageChannel;
}): Promise<'ok' | 'duplicate' | 'failed'> {
  if (!config() || !UUID.test(input.contactId)) return 'failed';
  try {
    const response = await rest('whatsapp_messages?on_conflict=twilio_sid', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=representation',
      body: JSON.stringify({
        contact_id: input.contactId,
        direction: 'in',
        body: input.body,
        twilio_sid: input.twilioSid,
        channel: input.channel,
      }),
    });
    if (response.status === 409) {
      console.warn('whatsapp inbound duplicate (409)', input.twilioSid);
      return 'duplicate';
    }
    if (!response.ok) {
      console.error('whatsapp inbound insert failed', response.status);
      return 'failed';
    }
    const rows = (await response.json()) as unknown;
    if (Array.isArray(rows) && rows.length === 0) {
      console.warn('whatsapp inbound duplicate (already stored)', input.twilioSid);
      return 'duplicate';
    }
    return 'ok';
  } catch (error) {
    console.error('whatsapp inbound insert failed', error instanceof Error ? error.message : 'error');
    return 'failed';
  }
}

export async function countInbound(contactId: string): Promise<number | null> {
  if (!config() || !UUID.test(contactId)) return null;
  try {
    const response = await rest(
      `whatsapp_messages?contact_id=eq.${contactId}&direction=eq.in&select=id`,
      { method: 'GET', prefer: 'count=exact', range: '0-0' },
    );
    if (!response.ok) return null;
    const header = response.headers.get('content-range');
    const total = header?.split('/')[1];
    if (!total || total === '*') return null;
    const count = Number(total);
    return Number.isFinite(count) ? count : null;
  } catch {
    return null;
  }
}

export async function recentMessages(contactId: string): Promise<HistoryMessage[]> {
  if (!config() || !UUID.test(contactId)) return [];
  try {
    const response = await rest(
      `whatsapp_messages?contact_id=eq.${contactId}&select=direction,body,channel,created_at&order=created_at.desc&limit=20`,
      { method: 'GET' },
    );
    if (!response.ok) return [];
    const rows = (await response.json()) as unknown;
    if (!Array.isArray(rows)) return [];
    const messages: HistoryMessage[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const record = row as Record<string, unknown>;
      if ((record.direction !== 'in' && record.direction !== 'out') || typeof record.body !== 'string') continue;
      const message: HistoryMessage = { direction: record.direction, body: record.body };
      if (record.channel === 'whatsapp' || record.channel === 'sms') message.channel = record.channel;
      if (typeof record.created_at === 'string') message.at = record.created_at;
      messages.push(message);
    }
    return messages.reverse();
  } catch (error) {
    console.error('whatsapp history load failed', error instanceof Error ? error.message : 'error');
    return [];
  }
}

export async function saveLead(
  contact: WhatsappContact,
  turn: AssistantTurn,
  status: string,
): Promise<void> {
  if (!config() || !UUID.test(contact.id)) return;
  const patch: Record<string, string | boolean> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (turn.handoff) patch.handoff = true;
  if (turn.name) patch.name = turn.name;
  if (turn.email) patch.email = turn.email;
  if (turn.weddingDate) patch.wedding_date = turn.weddingDate;
  if (turn.destination) patch.destination = turn.destination;
  if (turn.guestCount) patch.guest_count = turn.guestCount;
  if (turn.budget) patch.budget = turn.budget;

  try {
    const response = await rest(`whatsapp_contacts?id=eq.${contact.id}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: JSON.stringify(patch),
    });
    if (!response.ok) console.error('whatsapp contact update failed', response.status);
  } catch (error) {
    console.error('whatsapp contact update failed', error instanceof Error ? error.message : 'error');
  }
}

export async function insertOutbound(contactId: string, body: string, channel: MessageChannel = 'whatsapp'): Promise<void> {
  if (!config() || !UUID.test(contactId)) return;
  try {
    const response = await rest('whatsapp_messages', {
      method: 'POST',
      prefer: 'return=minimal',
      body: JSON.stringify({
        contact_id: contactId,
        direction: 'out',
        body,
        channel,
      }),
    });
    if (!response.ok) console.error('whatsapp outbound insert failed', response.status);
  } catch (error) {
    console.error('whatsapp outbound insert failed', error instanceof Error ? error.message : 'error');
  }
}

function asContact(value: unknown): WhatsappContact | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.phone !== 'string') return null;
  return {
    id: row.id,
    phone: row.phone,
    profile_name: typeof row.profile_name === 'string' ? row.profile_name : null,
    name: typeof row.name === 'string' ? row.name : null,
    email: typeof row.email === 'string' ? row.email : null,
    wedding_date: typeof row.wedding_date === 'string' ? row.wedding_date : null,
    destination: typeof row.destination === 'string' ? row.destination : null,
    guest_count: typeof row.guest_count === 'string' ? row.guest_count : null,
    budget: typeof row.budget === 'string' ? row.budget : null,
    status: typeof row.status === 'string' ? row.status : 'new',
    handoff: row.handoff === true,
  };
}
