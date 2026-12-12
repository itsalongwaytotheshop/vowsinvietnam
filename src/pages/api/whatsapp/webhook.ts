import type { APIRoute } from 'astro';
import personaText from '../../../lib/assistant/persona.md?raw';
import { defer } from '../../../lib/whatsapp/background';
import { serverEnv } from '../../../lib/whatsapp/env';
import { notifyHandoff } from '../../../lib/whatsapp/handoff';
import { channelFromAddress } from '../../../lib/whatsapp/phone';
import { completeWithGrok } from '../../../lib/whatsapp/grok';
import {
  RESPONSE_DEADLINE_MS,
  cadenceWaitMs,
  fallbackReply,
  replyToInbound,
  type ReplyDeps,
  type ReplyResult,
} from '../../../lib/whatsapp/reply';
import { formParams, isValidTwilioSignature, twilioWebhookUrl } from '../../../lib/whatsapp/signature';
import {
  countInbound,
  insertInbound,
  insertOutbound,
  recentMessages,
  saveLead,
  upsertContact,
} from '../../../lib/whatsapp/store';
import { emptyTwiml, messageTwiml, xmlResponse } from '../../../lib/whatsapp/twiml';
import {
  findLeadProfiles,
  leadProfileClient,
  upsertWeddingLeadProfile,
  type LeadProfileClient,
} from '../../../lib/lead-profile';

export const prerender = false;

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

/** Lead-profile REST calls on the reply path get the same short timeout as the message store. */
function boundedProfileClient(): LeadProfileClient | null {
  const client = leadProfileClient(serverEnv);
  if (!client) return null;
  return {
    ...client,
    fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(2_500) }),
  };
}

function liveDeps(): ReplyDeps {
  const profileClient = boundedProfileClient();
  return {
    persona: personaText,
    freeMessageLimit: serverEnv('FREE_MESSAGE_LIMIT'),
    upsertContact,
    insertInbound,
    recentMessages,
    countInbound,
    findProfile: async (phone) =>
      profileClient ? ((await findLeadProfiles(profileClient, { phone }))[0] ?? null) : null,
    complete: (messages, options) => completeWithGrok(messages, options),
    saveLead,
    insertOutbound: (contactId, body, channel) => insertOutbound(contactId, body, channel),
    upsertProfile: (input) => upsertWeddingLeadProfile(profileClient, input),
    notifyHandoff,
    defer,
  };
}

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

  // The reply is always answered inline as TwiML. Every step inside is time-boxed; this outer
  // deadline is a last line of defence so Twilio (15 s) always gets a reply, never silence.
  const work = replyToInbound({ messageSid, from, body, profileName, channel, receivedAt }, liveDeps()).catch(
    (error: unknown): ReplyResult => {
      console.error('whatsapp reply crashed, sending fallback', error instanceof Error ? error.message : 'error');
      return { kind: 'message', text: fallbackReply(false), source: 'fallback' };
    },
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<ReplyResult>((resolve) => {
    timer = setTimeout(() => {
      console.error('whatsapp reply hit the response deadline, sending fallback', messageSid);
      resolve({ kind: 'message', text: fallbackReply(false), source: 'fallback' });
    }, RESPONSE_DEADLINE_MS - (Date.now() - receivedAt));
  });
  const result = await Promise.race([work, deadline]);
  if (timer) clearTimeout(timer);

  if (result.kind === 'silent') {
    console.warn('whatsapp no reply: duplicate delivery', messageSid);
    return xmlResponse(emptyTwiml());
  }

  // Human texting cadence: a short jittered pause (~3–5 s from arrival, generation time included).
  const wait = cadenceWaitMs(result.text, Date.now() - receivedAt);
  if (wait > 0) await sleep(wait);
  console.info('whatsapp replied', channel, result.source, Date.now() - receivedAt, 'ms');
  return xmlResponse(messageTwiml(result.text));
};
