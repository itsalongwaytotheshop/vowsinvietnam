import type { APIRoute } from 'astro';
import { validateLead } from '../../lib/calculator-lead';
import { leadProfileClient, upsertWeddingLeadProfile } from '../../lib/lead-profile';

export const prerender = false;

const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 8;
const hits = new Map<string, number[]>();

function json(body: unknown, status: number, extra?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra,
    },
  });
}

/** Runtime lookup. The name is a variable so the value is not baked in at build time. */
function serverEnv(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const value = proc?.env?.[name];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function clientIp(request: Request, clientAddress: string | undefined) {
  if (clientAddress) return clientAddress;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || 'unknown';
}

function allowed(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((time) => now - time >= WINDOW_MS)) hits.delete(key);
    }
  }
  return true;
}

export const GET: APIRoute = () => json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST' });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const supabaseUrl = serverEnv('SUPABASE_URL');
  const serviceKey = serverEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return json({ ok: false, error: 'unavailable' }, 503);
  }

  let ip = 'unknown';
  try {
    ip = clientIp(request, clientAddress);
  } catch {
    ip = clientIp(request, undefined);
  }
  if (!allowed(ip)) {
    return json({ ok: false, error: 'rate-limit' }, 429);
  }

  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > 30_000) return json({ ok: false, error: 'too-large' }, 413);

  let text = '';
  try {
    text = await request.text();
  } catch {
    return json({ ok: false, error: 'invalid' }, 400);
  }
  if (text.length > 30_000) return json({ ok: false, error: 'too-large' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: 'invalid' }, 400);
  }

  const lead = validateLead(body);
  if (!lead.ok) return json({ ok: false, error: lead.error }, lead.status);

  const userAgent = request.headers.get('user-agent')?.replace(/[\u0000-\u001F]/g, '').slice(0, 400) || null;
  const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/calculator_leads`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        name: lead.row.name,
        email: lead.row.email,
        marketing_opt_in: lead.row.marketing_opt_in,
        estimate: lead.row.estimate,
        destination: lead.row.destination,
        guests: lead.row.guests,
        month: lead.row.month,
        user_agent: userAgent,
      }),
    });
  } catch (error) {
    console.error('calculator lead insert failed', error instanceof Error ? error.name : 'network');
    return json({ ok: false, error: 'unavailable' }, 502);
  }

  if (!response.ok) {
    console.error('calculator lead insert failed', response.status);
    return json({ ok: false, error: 'unavailable' }, 502);
  }

  // Unified couple profile for planner handoff. Fail-soft: never breaks the calculator response.
  try {
    const totals = lead.row.estimate.totals;
    const usd = (value: number) => `US${Math.round(value).toLocaleString('en-US')}`;
    const result = await upsertWeddingLeadProfile(leadProfileClient(serverEnv), {
      source_channel: 'calculator',
      email: lead.row.email,
      couple_names: lead.row.name,
      preferred_destination: destinationName(lead.row.destination),
      approximate_date: lead.row.month,
      guest_count: lead.row.guests,
      budget_range: `${usd(totals.lowUsd)}–${usd(totals.highUsd)} (calculator estimate)`,
      currency: totals.currency,
      profile_json: {
        calculator: {
          destination_slug: lead.row.destination,
          month: lead.row.month,
          guests: lead.row.guests,
          estimate: lead.row.estimate,
          marketing_opt_in: lead.row.marketing_opt_in,
          submitted_at: new Date().toISOString(),
        },
      },
    });
    if (!result.ok) console.error('lead profile upsert failed', result.error);
  } catch (error) {
    console.error('lead profile upsert failed', error instanceof Error ? error.name : 'unknown');
  }

  return json({ ok: true }, 200);
};

function destinationName(slug: string): string {
  return slug
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}
