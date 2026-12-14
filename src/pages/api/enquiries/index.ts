import type { APIRoute } from 'astro';
import { UUID_RE, cleanString, isRecord, json, rateLimiter, readJsonBody } from '../../../lib/api';
import { COUPLE_PROFILE_COLUMNS, briefSnapshot, type CoupleProfile } from '../../../lib/couple';
import { derivedToken, randomToken, sha256Hex } from '../../../lib/crypto';
import {
  INBOX_VENDOR_COLUMNS,
  MESSAGE_COLUMNS,
  THREAD_COLUMNS,
  buildEnquiryEmail,
  emailSendingStatus,
  relayAddress,
  sendViaResend,
  type EnquiryMessage,
  type EnquiryThread,
  type InboxVendor,
} from '../../../lib/enquiries';
import { isSameOriginPost } from '../../../lib/http.mjs';
import { isTestVendorSlug } from '../../../lib/test-vendors';
import { serverEnv } from '../../../lib/server-env';
import { createServiceClient } from '../../../lib/supabase-admin';

export const prerender = false;

const sendLimit = rateLimiter(60 * 60 * 1000, 30);

/** The member's threads, messages and public vendor fields, read through RLS with their own session. */
export const GET: APIRoute = async ({ locals }) => {
  const { supabase, user } = locals;
  if (!supabase || !user) return json({ ok: false, error: 'sign-in-required' }, 401);

  const threads = await supabase.from('enquiry_threads').select(THREAD_COLUMNS).order('last_message_at', { ascending: false, nullsFirst: false });
  if (threads.error) return json({ ok: false, error: 'unavailable' }, 502);
  const threadRows = (threads.data ?? []) as unknown as EnquiryThread[];
  const ids = threadRows.map((t) => t.id);
  const vendorIds = [...new Set(threadRows.map((t) => t.vendor_id))];

  const [messages, vendors] = await Promise.all([
    ids.length
      ? supabase.from('enquiry_messages').select(MESSAGE_COLUMNS).in('thread_id', ids).order('created_at')
      : Promise.resolve({ data: [], error: null }),
    vendorIds.length
      ? supabase.from('vendors').select(INBOX_VENDOR_COLUMNS).in('id', vendorIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (messages.error || vendors.error) return json({ ok: false, error: 'unavailable' }, 502);
  const messageRows = (messages.data ?? []) as unknown as EnquiryMessage[];
  const vendorRows = (vendors.data ?? []) as unknown as InboxVendor[];

  return json({
    ok: true,
    threads: threadRows.map((thread) => ({
      ...thread,
      vendor: vendorRows.find((v) => v.id === thread.vendor_id) ?? null,
      messages: messageRows
        .filter((m) => m.thread_id === thread.id)
        .map((m) => (m.flagged ? { ...m, body_text: null } : m)),
    })),
  });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!isSameOriginPost(request)) return json({ ok: false, error: 'forbidden' }, 403);
  const { supabase, user } = locals;
  if (!supabase || !user) return json({ ok: false, error: 'Please sign in again.' }, 401);
  if (!sendLimit(user.id)) return json({ ok: false, error: 'You have sent a lot of enquiries in the last hour. Please try again later.' }, 429);

  const admin = createServiceClient();
  if (!admin) return json({ ok: false, error: 'Enquiries are not available right now.' }, 503);

  const body = await readJsonBody(request, 20_000);
  if (!body.ok || !isRecord(body.value)) return json({ ok: false, error: 'The form could not be read.' }, 400);
  const vendorId = typeof body.value.vendor_id === 'string' ? body.value.vendor_id : '';
  if (!UUID_RE.test(vendorId)) return json({ ok: false, error: 'Choose a vendor from the directory.' }, 422);
  const message = cleanString(body.value.message, 5000);
  if (!message || message.length < 10) return json({ ok: false, error: 'Write a short message to the vendor.' }, 422);
  const subjectInput = cleanString(body.value.subject, 200);

  // The couple's brief, through RLS.
  const profileResult = await supabase.from('couple_profiles').select(COUPLE_PROFILE_COLUMNS).eq('user_id', user.id).maybeSingle();
  if (profileResult.error) return json({ ok: false, error: 'Your brief could not be loaded.' }, 502);
  const profile = profileResult.data as unknown as CoupleProfile | null;
  if (!profile) return json({ ok: false, error: 'brief-required' }, 409);

  // Vendor through the service role: only the fields needed to address the email.
  const vendorResult = await admin
    .from('vendors')
    .select('id, name, slug, email, category_key, listing_status')
    .eq('id', vendorId)
    .maybeSingle();
  if (vendorResult.error) return json({ ok: false, error: 'The vendor could not be loaded.' }, 502);
  const vendor = vendorResult.data as { id: string; name: string; slug: string | null; email: string | null; category_key: string | null; listing_status: string | null } | null;
  if (!vendor || vendor.listing_status === 'hidden' || isTestVendorSlug(vendor.slug)) return json({ ok: false, error: 'That vendor is not available.' }, 404);

  let existingQuery = admin
    .from('enquiry_threads')
    .select('id, status, subject')
    .eq('couple_id', profile.id)
    .eq('vendor_id', vendor.id);
  existingQuery = vendor.category_key ? existingQuery.eq('category_key', vendor.category_key) : existingQuery.is('category_key', null);
  const existing = await existingQuery.maybeSingle();
  if (existing.error) return json({ ok: false, error: 'Something went wrong. Please try again.' }, 502);

  const tokenSecret = serverEnv('ENQUIRY_TOKEN_SECRET');
  let threadId: string;
  let status: string;
  let subject: string;
  let token: string | null = null;
  const first = !existing.data;

  if (existing.data) {
    threadId = existing.data.id;
    status = existing.data.status;
    subject = existing.data.subject || 'Wedding enquiry via Vows in Vietnam';
    if (tokenSecret) token = derivedToken(tokenSecret, threadId);
  } else {
    threadId = crypto.randomUUID();
    // 32 bytes: HMAC-derived when ENQUIRY_TOKEN_SECRET is set (so follow-ups keep the same relay address), else random.
    token = tokenSecret ? derivedToken(tokenSecret, threadId) : randomToken(32);
    status = 'draft';
    subject = subjectInput || 'Wedding enquiry' + (profile.partner_names ? ' from ' + profile.partner_names : '') + ' via Vows in Vietnam';
    const created = await admin.from('enquiry_threads').insert({
      id: threadId,
      couple_id: profile.id,
      vendor_id: vendor.id,
      category_key: vendor.category_key,
      thread_token_hash: sha256Hex(token),
      status: 'draft',
      brief_snapshot: briefSnapshot(profile),
      subject,
      channel: 'email',
    });
    if (created.error) {
      console.error('enquiry thread insert failed', created.error.code);
      return json({ ok: false, error: 'Your enquiry could not be saved. Please try again.' }, 502);
    }
    await admin.from('enquiry_status_events').insert({ thread_id: threadId, from_status: null, to_status: 'draft', actor: 'couple' });
  }

  const inserted = await admin
    .from('enquiry_messages')
    .insert({ thread_id: threadId, direction: 'couple_to_vendor', body_text: message, channel: 'email' })
    .select('id')
    .single();
  if (inserted.error) {
    console.error('enquiry message insert failed', inserted.error.code);
    return json({ ok: false, error: 'Your message could not be saved. Please try again.' }, 502);
  }

  const now = new Date().toISOString();
  const sending = emailSendingStatus();
  let sent = false;
  let note: string | null = null;
  if (!sending.enabled) {
    note = sending.reason + ' Your enquiry is saved as a draft and will be sent once it is switched on.';
  } else if (!vendor.email) {
    note = 'This vendor has no email address on file yet, so your enquiry is saved as a draft. We will pass it on another way.';
  } else if (!token) {
    note = 'Follow-up emails need ENQUIRY_TOKEN_SECRET to be set. Your message is saved as a draft.';
  } else {
    const email = buildEnquiryEmail({ vendorName: vendor.name, message, profile, first });
    const result = await sendViaResend({
      apiKey: sending.apiKey,
      from: sending.from,
      to: vendor.email,
      replyTo: relayAddress(token),
      subject: first ? subject : 'Re: ' + subject,
      text: email.text,
      html: email.html,
      threadId,
    });
    if (result.ok) {
      sent = true;
      await admin.from('enquiry_messages').update({ provider_message_id: result.id }).eq('id', inserted.data.id);
    } else {
      console.error('resend send failed', result.status);
      note = 'The email could not be sent just now. Your enquiry is saved as a draft.';
    }
  }

  const nextStatus = sent && status === 'draft' ? 'sent' : status;
  const threadUpdate: Record<string, unknown> = { last_message_at: now };
  if (nextStatus !== status) threadUpdate.status = nextStatus;
  if (sent) {
    const current = await admin.from('enquiry_threads').select('vendor_unread').eq('id', threadId).single();
    threadUpdate.vendor_unread = ((current.data?.vendor_unread as number | undefined) ?? 0) + 1;
  }
  await admin.from('enquiry_threads').update(threadUpdate).eq('id', threadId);
  if (nextStatus !== status) {
    await admin.from('enquiry_status_events').insert({ thread_id: threadId, from_status: status, to_status: nextStatus, actor: 'couple' });
  }

  return json({ ok: true, thread_id: threadId, status: nextStatus, sent, note });
};
