import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { isSameOriginPost } from '../../lib/http.mjs';
import { serverEnv } from '../../lib/server-env';
import { validatePublicEnquiry, type PublicEnquiryRow } from '../../lib/public-enquiry';
import { leadProfileClient, normalizePlanningMode, upsertWeddingLeadProfile, type PlanningMode } from '../../lib/lead-profile';

const PLANNING_LABELS: Record<PlanningMode, string> = {
  full_planner: 'Full wedding planner',
  diy_self_book: 'Build it ourselves & book our own vendors',
  hybrid: 'Mix of both',
  undecided: 'Not sure yet',
};

/** Fail-soft: the couple's unified profile must never break the form response. */
async function saveLeadProfile(id: string, row: PublicEnquiryRow, planning: PlanningMode | null) {
  const names = [row.name, row.partner_name].filter(Boolean).join(' & ');
  const result = await upsertWeddingLeadProfile(leadProfileClient(serverEnv), {
    source_channel: 'web_enquire',
    email: row.email,
    phone: row.phone,
    couple_names: names,
    origin_country: row.country,
    preferred_destination: row.destinations.join(', ') || null,
    approximate_date: row.wedding_date,
    guest_count: row.guests,
    budget_range: row.budget,
    currency: row.budget && /usd/i.test(row.budget) ? 'USD' : null,
    planning_mode: planning,
    ceremony_type: row.ceremony_style,
    notes: row.message,
    profile_json: {
      web_enquire: {
        enquiry_id: id || null,
        partner_name: row.partner_name,
        guests: row.guests,
        budget: row.budget,
        planning_style: planning,
        calculator_summary: row.calculator_summary,
        source_url: row.source_url,
        submitted_at: new Date().toISOString(),
      },
    },
  });
  if (!result.ok) console.error('lead profile upsert failed', result.error);
}

export const prerender = false;

const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 6;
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

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
}

function isTestSubmission(row: PublicEnquiryRow) {
  return row.name.includes('[QA TEST]') || /@example\.(com|org|net)$/.test(row.email);
}

/** Internal heads-up to our own inbox only (HANDOFF_EMAIL). Never emails a vendor or planner. Fail-soft. */
async function notifyInbox(id: string, row: PublicEnquiryRow, planning: PlanningMode | null) {
  const apiKey = serverEnv('RESEND_API_KEY');
  const to = serverEnv('HANDOFF_EMAIL');
  if (!apiKey || !to || isTestSubmission(row)) return;
  const lines: [string, string | null][] = [
    ['Name', row.name],
    ['Partner', row.partner_name],
    ['Email', row.email],
    ['Phone', row.phone],
    ['Travelling from', row.country],
    ['Destinations', row.destinations.join(', ') || null],
    ['When', row.wedding_date],
    ['Guests', row.guests],
    ['Budget', row.budget],
    ['Ceremony', row.ceremony_style],
    ['Planning style', planning ? PLANNING_LABELS[planning] : null],
    ['Calculator', row.calculator_summary],
    ['Message', row.message],
  ];
  const filled = lines.filter((entry): entry is [string, string] => Boolean(entry[1]));
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send(
      {
        from: serverEnv('RESEND_FROM') || 'Vows in Vietnam <hello@vowsinvietnam.com>',
        to: [to],
        replyTo: row.email,
        subject: `New website enquiry: ${row.name} (${row.country})`,
        text: filled.map(([label, value]) => `${label}: ${value}`).join('\n') + `\n\nEnquiry id: ${id}`,
        html:
          '<h2>New website enquiry</h2><table>' +
          filled
            .map(([label, value]) => `<tr><td style="padding:4px 12px 4px 0;vertical-align:top"><strong>${escapeHtml(label)}</strong></td><td style="white-space:pre-wrap">${escapeHtml(value)}</td></tr>`)
            .join('') +
          `</table><p style="color:#888">Enquiry id: ${escapeHtml(id)}</p>`,
      },
      { idempotencyKey: `public-enquiry/${id}` },
    );
    if (error) console.error('enquiry notify failed', error.name);
  } catch (error) {
    console.error('enquiry notify failed', error instanceof Error ? error.name : 'unknown');
  }
}

export const GET: APIRoute = () => json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST' });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!isSameOriginPost(request)) return json({ ok: false, error: 'forbidden' }, 403);

  const supabaseUrl = serverEnv('SUPABASE_URL') || serverEnv('PUBLIC_SUPABASE_URL');
  const serviceKey = serverEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'unavailable' }, 503);

  let ip = 'unknown';
  try {
    ip = clientIp(request, clientAddress);
  } catch {
    ip = clientIp(request, undefined);
  }
  if (!allowed(ip)) return json({ ok: false, error: 'Too many enquiries just now. Please try again shortly.' }, 429);

  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > 30_000) return json({ ok: false, error: 'too-large' }, 413);

  let raw = '';
  try {
    raw = await request.text();
  } catch {
    return json({ ok: false, error: 'Please check the form and try again.' }, 400);
  }
  if (raw.length > 30_000) return json({ ok: false, error: 'too-large' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: 'Please check the form and try again.' }, 400);
  }

  const result = validatePublicEnquiry(body);
  if (!result.ok) return json({ ok: false, error: result.error, field: result.field }, result.status);
  if (result.spam) return json({ ok: true }, 200);

  const row = result.row;
  if (!row.source_url) row.source_url = request.headers.get('referer')?.slice(0, 1000) || null;
  const userAgent = request.headers.get('user-agent')?.replace(/[\u0000-\u001F]/g, '').slice(0, 400) || null;

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/public_enquiries?select=id`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ ...row, user_agent: userAgent }),
    });
  } catch (error) {
    console.error('public enquiry insert failed', error instanceof Error ? error.name : 'network');
    return json({ ok: false, error: 'unavailable' }, 502);
  }

  if (!response.ok) {
    console.error('public enquiry insert failed', response.status);
    return json({ ok: false, error: 'unavailable' }, 502);
  }

  let id = '';
  try {
    const inserted = (await response.json()) as { id?: string }[];
    id = inserted?.[0]?.id ?? '';
  } catch {
    id = '';
  }

  const planning = normalizePlanningMode((body as Record<string, unknown>).planning_style);
  await Promise.all([
    saveLeadProfile(id, row, planning).catch((error: unknown) => {
      console.error('lead profile upsert failed', error instanceof Error ? error.name : 'unknown');
    }),
    notifyInbox(id, row, planning),
  ]);
  return json({ ok: true, id }, 200);
};
