import type { APIRoute } from 'astro';
import personaText from '../../../lib/assistant/persona.md?raw';
import { defer } from '../../../lib/whatsapp/background';
import { serverEnv } from '../../../lib/whatsapp/env';
import { notifyHandoff } from '../../../lib/whatsapp/handoff';
import { channelFromAddress, e164FromWhatsapp, hashPhone, type MessageChannel } from '../../../lib/whatsapp/phone';
import {
  FALLBACK_REPLY,
  FREE_LIMIT_REPLY,
  SMS_REPLY_LIMIT,
  buildChatMessages,
  emptyTurn,
  humanReplyDelayMs,
  isOverFreeLimit,
  parseFreeMessageLimit,
  trimReply,
  type AssistantTurn,
  type HistoryMessage,
} from '../../../lib/whatsapp/prompt';
import { completeWithGrok } from '../../../lib/whatsapp/grok';
import { sendChannelMessage } from '../../../lib/whatsapp/send';
import { formParams, isValidTwilioSignature, twilioWebhookUrl } from '../../../lib/whatsapp/signature';
import {
  countInbound,
  insertInbound,
  insertOutbound,
  recentMessages,
  saveLead,
  upsertContact,
  type WhatsappContact,
} from '../../../lib/whatsapp/store';
import { emptyTwiml, messageTwiml, xmlResponse } from '../../../lib/whatsapp/twiml';
import {
  findLeadProfiles,
  leadProfileClient,
  upsertWeddingLeadProfile,
  type LeadProfileRow,
} from '../../../lib/lead-profile';

export const prerender = false;

/**
 * Generation budget for an inline TwiML reply. Past this we answer Twilio with empty TwiML and
 * send the reply over the REST API in the background, so Twilio's 15 s webhook timeout (11200)
 * is never hit.
 */
const REPLY_BUDGET_MS = 10_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const MAX_BODY = 100_000;
const DELIVERY_STATUSES = new Set([
  'accepted',
  'scheduled',
  'queued',
  'sending',
  'sent',
  'delivered',
  'undelivered',
  'failed',
  'read',
  'canceled',
  'cancelled',
]);

type ReplyResult = { kind: 'silent' } | { kind: 'message'; text: string };

export const GET: APIRoute = () =>
  new Response('Method not allowed', {
    status: 405,
    headers: { Allow: 'POST', 'Cache-Control': 'no-store' },
  });

export const POST: APIRoute = async ({ request }) => {
  const receivedAt = Date.now();
  const declared = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    return new Response('Payload too large', { status: 413 });
  }

  let raw = '';
  try {
    raw = await request.text();
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  if (raw.length > MAX_BODY) return new Response('Payload too large', { status: 413 });

  const params = formParams(raw);
  const url = serverEnv('TWILIO_WEBHOOK_URL') || twilioWebhookUrl(request);
  const valid = isValidTwilioSignature({
    authToken: serverEnv('TWILIO_AUTH_TOKEN'),
    signature: request.headers.get('x-twilio-signature'),
    url,
    params,
  });
  if (!valid) {
    console.warn('whatsapp signature rejected');
    return new Response('Forbidden', { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }

  const deliveryStatus = (params.MessageStatus || '').toLowerCase();
  if (deliveryStatus && DELIVERY_STATUSES.has(deliveryStatus)) {
    return new Response(null, { status: 204 });
  }

  const messageSid = params.MessageSid || params.SmsMessageSid || '';
  const from = params.From || '';
  if (!messageSid || !from) return new Response('Bad request', { status: 400 });

  const inbound = (params.Body || '').replace(/\u0000/g, '').trim().slice(0, 4000);
  const numMedia = Number(params.NumMedia || 0);
  const body = inbound || (numMedia > 0 ? '[attachment]' : '[empty]');
  const profileName = (params.ProfileName || '').replace(/\u0000/g, '').trim().slice(0, 120);
  // WhatsApp senders arrive as `whatsapp:+E.164`; plain SMS arrives as `+E.164`.
  const channel = channelFromAddress(from);

  const work = replyToInbound({ messageSid, from, body, profileName, channel }).catch((error: unknown): ReplyResult => {
    console.error('whatsapp reply failed', error instanceof Error ? error.message : 'error');
    return { kind: 'message', text: FALLBACK_REPLY };
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), REPLY_BUDGET_MS);
  });
  const winner = await Promise.race([work.then((result) => ({ result })), timeout]);
  if (timer) clearTimeout(timer);

  if (winner === 'timeout') {
    defer(
      work.then(async (result) => {
        if (result.kind !== 'message') return;
        await sendChannelMessage({ to: from, body: result.text, channel });
      }),
    );
    return xmlResponse(emptyTwiml());
  }

  if (winner.result.kind === 'silent') return xmlResponse(emptyTwiml());

  // Human texting cadence: don't fire back a sub-second reply. Pad to a jittered ~5–9 s from
  // when the message arrived (generation time counts toward it). Always well under 15 s.
  const wait = humanReplyDelayMs(winner.result.text) - (Date.now() - receivedAt);
  if (wait > 0) await sleep(wait);
  return xmlResponse(messageTwiml(winner.result.text));
};

async function replyToInbound(input: {
  messageSid: string;
  from: string;
  body: string;
  profileName: string;
  channel: MessageChannel;
}): Promise<ReplyResult> {
  const phone = e164FromWhatsapp(input.from);
  const contact = phone
    ? await upsertContact({
        phoneHash: hashPhone(phone),
        phone,
        profileName: input.profileName,
        channel: input.channel,
      })
    : null;

  if (contact) {
    const inserted = await insertInbound({
      contactId: contact.id,
      body: input.body,
      twilioSid: input.messageSid,
      channel: input.channel,
    });
    if (inserted === 'duplicate') return { kind: 'silent' };
  }

  const limit = parseFreeMessageLimit(serverEnv('FREE_MESSAGE_LIMIT'));
  let history: HistoryMessage[] = [{ direction: 'in', body: input.body }];
  let inboundCount = 1;
  let profile: LeadProfileRow | null = null;
  const profileClient = leadProfileClient(serverEnv);
  if (contact) {
    const [stored, counted, profiles] = await Promise.all([
      recentMessages(contact.id),
      countInbound(contact.id),
      profileClient
        ? findLeadProfiles(profileClient, { phone: contact.phone }).catch(() => [] as LeadProfileRow[])
        : Promise.resolve([] as LeadProfileRow[]),
    ]);
    if (stored.length > 0) history = stored;
    if (counted != null) inboundCount = counted;
    profile = profiles[0] ?? null;
  }
  if (history[history.length - 1]?.body !== input.body) {
    history = [...history, { direction: 'in', body: input.body }];
  }

  const over = isOverFreeLimit(inboundCount, limit);
  const answered = over ? emptyTurn(FREE_LIMIT_REPLY) : await answer(history, contact, profile, input.profileName, input.channel);
  const turn =
    input.channel === 'sms' ? { ...answered, reply: trimReply(answered.reply, SMS_REPLY_LIMIT) } : answered;

  if (contact) {
    const status = turn.handoff || contact.handoff ? 'handed_off' : over ? 'limited' : 'chatting';
    await saveLead(contact, turn, status);
    // Unified couple profile for planner handoff. Background + fail-soft: never delays or breaks the reply.
    defer(
      upsertWeddingLeadProfile(profileClient, {
        source_channel: input.channel,
        phone: contact.phone,
        whatsapp_contact_id: contact.id,
        email: turn.email || contact.email,
        couple_names: turn.name || contact.name,
        origin_country: turn.originCountry,
        preferred_destination: turn.destination || contact.destination,
        approximate_date: turn.weddingDate || contact.wedding_date,
        guest_count: turn.guestCount || contact.guest_count,
        budget_range: turn.budget || contact.budget,
        planning_mode: turn.planningMode,
        notes: turn.notes,
        planner_summary: turn.plannerSummary,
        profile_json: {
          ...(input.profileName ? { whatsapp_profile_name: input.profileName } : {}),
          ...(turn.guestCount ? { guest_count_text: turn.guestCount } : {}),
          ...(turn.handoff ? { linh_handoff_reason: turn.handoffReason || 'ready' } : {}),
        },
      }).then((result) => {
        if (!result.ok) console.error('lead profile upsert failed', result.error);
      }),
    );
    if (turn.handoff && !contact.handoff) {
      try {
        await notifyHandoff({
          contactId: contact.id,
          phone: contact.phone,
          profileName: input.profileName || contact.profile_name || '',
          name: turn.name || contact.name || '',
          email: turn.email || contact.email || '',
          weddingDate: turn.weddingDate || contact.wedding_date || '',
          destination: turn.destination || contact.destination || '',
          guestCount: turn.guestCount || contact.guest_count || '',
          budget: turn.budget || contact.budget || '',
          reason: turn.handoffReason,
          history: [...history, { direction: 'out', body: turn.reply }],
        });
      } catch (error) {
        console.error('whatsapp handoff failed', error instanceof Error ? error.message : 'error');
      }
    }
    await insertOutbound(contact.id, turn.reply, input.channel);
  }

  return { kind: 'message', text: turn.reply };
}

async function answer(
  history: HistoryMessage[],
  contact: WhatsappContact | null,
  profile: LeadProfileRow | null,
  profileName: string,
  channel: MessageChannel,
): Promise<AssistantTurn> {
  try {
    return await completeWithGrok(
      buildChatMessages({
        persona: personaText,
        history,
        lead: {
          name: contact?.name,
          email: contact?.email,
          weddingDate: contact?.wedding_date,
          destination: contact?.destination,
          guestCount: contact?.guest_count,
          budget: contact?.budget,
          originCountry: profile?.origin_country,
          planningMode: profile?.planning_mode,
          profileName: profileName || contact?.profile_name,
          handoff: contact?.handoff,
        },
        channel,
      }),
    );
  } catch (error) {
    console.error('whatsapp grok failed', error instanceof Error ? error.message : 'error');
    return emptyTurn(FALLBACK_REPLY);
  }
}
