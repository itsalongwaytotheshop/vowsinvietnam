import type { APIRoute } from 'astro';
import { isRecord, json } from '../../../lib/api';
import { safeEqual, sha256Hex, verifySvixSignature } from '../../../lib/crypto';
import { extractRelayToken, htmlToText, stripQuotedReply } from '../../../lib/enquiries';
import { serverEnv } from '../../../lib/server-env';
import { createServiceClient } from '../../../lib/supabase-admin';

export const prerender = false;

const LATER_STAGES = new Set(['shortlisted', 'quoted', 'booked', 'declined', 'archived']);

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

async function fetchReceivedEmail(apiKey: string, emailId: string): Promise<{ text?: string; html?: string } | null> {
  try {
    const response = await fetch('https://api.resend.com/emails/receiving/' + encodeURIComponent(emailId), {
      headers: { Authorization: 'Bearer ' + apiKey },
    });
    if (!response.ok) return null;
    return (await response.json()) as { text?: string; html?: string };
  } catch {
    return null;
  }
}

export const GET: APIRoute = () => json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST' });

/**
 * Resend inbound webhook (email.received) for replies to enquiry+<token>@reply.vowsinvietnam.com.
 * RESEND_WEBHOOK_SECRET: a Svix "whsec_..." secret (Resend's signing secret), or any other value,
 * which must then arrive in the x-webhook-secret header.
 */
export const POST: APIRoute = async ({ request }) => {
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 2_000_000) return json({ ok: false, error: 'invalid' }, 400);

  const secret = serverEnv('RESEND_WEBHOOK_SECRET');
  if (secret) {
    const valid = secret.startsWith('whsec_')
      ? verifySvixSignature(
          secret,
          {
            id: request.headers.get('svix-id'),
            timestamp: request.headers.get('svix-timestamp'),
            signature: request.headers.get('svix-signature'),
          },
          raw,
        )
      : safeEqual(request.headers.get('x-webhook-secret') ?? '', secret);
    if (!valid) return json({ ok: false, error: 'unauthorised' }, 401);
  }

  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: 'invalid' }, 400);
  }
  if (!isRecord(event) || !isRecord(event.data)) return json({ ok: false, error: 'invalid' }, 400);
  if (event.type && event.type !== 'email.received') return json({ ok: true, ignored: 'event-type' });
  const data = event.data;

  const token = extractRelayToken([...asList(data.to), ...asList(data.cc), ...asList(data.bcc)]);
  if (!token) return json({ ok: true, ignored: 'no-relay-address' });

  const admin = createServiceClient();
  if (!admin) return json({ ok: false, error: 'unavailable' }, 503);

  const threadResult = await admin
    .from('enquiry_threads')
    .select('id, status, couple_unread, vendor_first_reply_at')
    .eq('thread_token_hash', sha256Hex(token))
    .maybeSingle();
  if (threadResult.error) return json({ ok: false, error: 'unavailable' }, 503);
  const thread = threadResult.data as { id: string; status: string; couple_unread: number; vendor_first_reply_at: string | null } | null;
  if (!thread) return json({ ok: true, ignored: 'unknown-thread' });

  let text = typeof data.text === 'string' ? data.text : '';
  let html = typeof data.html === 'string' ? data.html : '';
  const emailId = typeof data.email_id === 'string' ? data.email_id : typeof data.id === 'string' ? data.id : null;
  const apiKey = serverEnv('RESEND_API_KEY');
  if (!text && !html && emailId && apiKey) {
    const full = await fetchReceivedEmail(apiKey, emailId);
    text = full?.text ?? '';
    html = full?.html ?? '';
  }
  const body = stripQuotedReply(text || htmlToText(html) || '(No message text. The vendor may have sent an attachment only.)');
  const messageIdHeader = typeof data.message_id === 'string' ? data.message_id.slice(0, 500) : emailId;
  const attachments = asList(data.attachments)
    .filter(isRecord)
    .map((a) => ({ filename: a.filename ?? null, content_type: a.content_type ?? null, size: a.size ?? null }));

  const inserted = await admin.from('enquiry_messages').insert({
    thread_id: thread.id,
    direction: 'vendor_to_couple',
    body_text: body,
    body_html_sanitised: null,
    attachments,
    channel: 'email',
    provider_message_id: emailId,
    message_id_header: messageIdHeader,
    auth_results: { from: typeof data.from === 'string' ? data.from.slice(0, 500) : null, subject: typeof data.subject === 'string' ? data.subject.slice(0, 500) : null },
  });
  if (inserted.error) {
    if (inserted.error.code === '23505') return json({ ok: true, duplicate: true });
    console.error('inbound message insert failed', inserted.error.code);
    return json({ ok: false, error: 'unavailable' }, 503);
  }

  const now = new Date().toISOString();
  const nextStatus = LATER_STAGES.has(thread.status) ? thread.status : 'replied';
  await admin
    .from('enquiry_threads')
    .update({
      couple_unread: (thread.couple_unread ?? 0) + 1,
      status: nextStatus,
      last_message_at: now,
      vendor_first_reply_at: thread.vendor_first_reply_at ?? now,
    })
    .eq('id', thread.id);
  if (nextStatus !== thread.status) {
    await admin.from('enquiry_status_events').insert({ thread_id: thread.id, from_status: thread.status, to_status: nextStatus, actor: 'vendor_email' });
  }
  return json({ ok: true });
};
