/**
 * Linh's reply pipeline for one inbound WhatsApp/SMS message.
 *
 * Reliability rules (VOW-33):
 * - The reply is always produced inline and returned as TwiML. Nothing the couple sees depends on
 *   work that runs after the HTTP response (Vercel may freeze or end that work silently).
 * - Every network step is bounded: the database steps by short timeouts, the model by a deadline
 *   measured from when the message arrived, and the whole pipeline by RESPONSE_DEADLINE_MS, so the
 *   webhook always answers well inside Twilio's 15 s limit.
 * - Any failure is logged and falls back to a friendly reply. Linh never goes silent, except for a
 *   genuine Twilio retry of a message that was already handled.
 */
import { e164FromWhatsapp, hashPhone, type MessageChannel } from './phone.ts';
import {
  FALLBACK_REPLY,
  FREE_LIMIT_REPLY,
  INTRO_FALLBACK_REPLY,
  SMS_REPLY_LIMIT,
  buildChatMessages,
  emptyTurn,
  ensureIntroduction,
  humanReplyDelayMs,
  isOverFreeLimit,
  needsIntroduction,
  parseFreeMessageLimit,
  trimReply,
  type AssistantTurn,
  type ChatMessage,
  type HistoryMessage,
} from './prompt.ts';
import type { WhatsappContact } from './store.ts';
import type { HandoffNotice } from './handoff.ts';
import type { LeadProfileInput, LeadProfileRow } from '../lead-profile.ts';

/** Twilio gives up on a messaging webhook after 15 s. */
export const TWILIO_TIMEOUT_MS = 15_000;
/** Latest point (from arrival) at which the model must have answered. */
export const MODEL_DEADLINE_MS = 9_500;
/** Hard cap (from arrival) for the whole pipeline, including the human pause. */
export const RESPONSE_DEADLINE_MS = 12_000;
/** Budget for saving the turn after the reply is ready. */
export const PERSIST_TIMEOUT_MS = 1_800;

export type ReplyResult =
  | { kind: 'silent'; reason: 'duplicate' }
  | { kind: 'message'; text: string; source: 'model' | 'fallback' | 'limit' };

export interface InboundMessage {
  messageSid: string;
  from: string;
  body: string;
  profileName: string;
  channel: MessageChannel;
  /** Date.now() when the webhook received the message. */
  receivedAt: number;
}

export interface ReplyDeps {
  persona: string;
  freeMessageLimit?: string;
  upsertContact(input: { phoneHash: string; phone: string; profileName: string; channel: MessageChannel }): Promise<WhatsappContact | null>;
  insertInbound(input: { contactId: string; body: string; twilioSid: string; channel: MessageChannel }): Promise<'ok' | 'duplicate' | 'failed'>;
  recentMessages(contactId: string): Promise<HistoryMessage[]>;
  countInbound(contactId: string): Promise<number | null>;
  findProfile(phone: string): Promise<LeadProfileRow | null>;
  complete(messages: ChatMessage[], options: { timeoutMs: number }): Promise<AssistantTurn>;
  saveLead(contact: WhatsappContact, turn: AssistantTurn, status: string): Promise<void>;
  insertOutbound(contactId: string, body: string, channel: MessageChannel): Promise<void>;
  upsertProfile(input: LeadProfileInput): Promise<{ ok: boolean; error?: string }>;
  notifyHandoff(notice: HandoffNotice): Promise<unknown>;
  /** Best effort: lets slow bookkeeping finish after the response. Never used for the reply. */
  defer?(work: Promise<unknown>): void;
  now?(): number;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Resolve with `fallback` if `work` is slower than `ms` or fails. Logs either way. */
export async function bounded<T>(label: string, work: () => Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      console.error('whatsapp step timed out', label, ms);
      resolve(fallback);
    }, Math.max(0, ms));
  });
  const run = (async () => {
    try {
      return await work();
    } catch (error) {
      console.error('whatsapp step failed', label, errorText(error));
      return fallback;
    }
  })();
  try {
    return await Promise.race([run, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Milliseconds to pause before answering so it feels like a person texting, never past the cap. */
export function cadenceWaitMs(reply: string, elapsedMs: number, random: () => number = Math.random): number {
  const target = humanReplyDelayMs(reply, random);
  const room = RESPONSE_DEADLINE_MS - elapsedMs;
  return Math.max(0, Math.min(target - elapsedMs, room));
}

/** Fallback text that still opens with Linh's intro when this is the first reply. */
export function fallbackReply(introduce: boolean): string {
  return introduce ? INTRO_FALLBACK_REPLY : FALLBACK_REPLY;
}

export async function replyToInbound(input: InboundMessage, deps: ReplyDeps): Promise<ReplyResult> {
  const now = deps.now ?? Date.now;
  const elapsed = () => now() - input.receivedAt;

  const phone = e164FromWhatsapp(input.from);
  const contact = phone
    ? await bounded(
        'upsert-contact',
        () => deps.upsertContact({ phoneHash: hashPhone(phone), phone, profileName: input.profileName, channel: input.channel }),
        2_500,
        null,
      )
    : null;

  if (contact) {
    const inserted = await bounded(
      'insert-inbound',
      () => deps.insertInbound({ contactId: contact.id, body: input.body, twilioSid: input.messageSid, channel: input.channel }),
      2_500,
      'failed' as const,
    );
    if (inserted === 'duplicate') return { kind: 'silent', reason: 'duplicate' };
  }

  let stored: HistoryMessage[] = [];
  let inboundCount = 1;
  let profile: LeadProfileRow | null = null;
  if (contact) {
    const [messages, counted, found] = await Promise.all([
      bounded('recent-messages', () => deps.recentMessages(contact.id), 2_500, [] as HistoryMessage[]),
      bounded('count-inbound', () => deps.countInbound(contact.id), 2_500, null),
      bounded('find-profile', () => deps.findProfile(contact.phone), 2_500, null),
    ]);
    stored = messages;
    if (counted != null) inboundCount = counted;
    profile = found;
  }

  // Everything before the message being answered. It was just stored, so drop it from the tail.
  const prior = [...stored];
  const tail = prior[prior.length - 1];
  if (tail && tail.direction === 'in' && tail.body === input.body) prior.pop();
  const introduce = needsIntroduction(prior, input.channel, now());
  // The model only sees this channel's conversation; other channels' details arrive via the lead fields.
  const conversation: HistoryMessage[] = [
    ...prior.filter((message) => (message.channel ?? input.channel) === input.channel),
    { direction: 'in', body: input.body, channel: input.channel },
  ];

  const over = isOverFreeLimit(inboundCount, parseFreeMessageLimit(deps.freeMessageLimit));
  let turn: AssistantTurn;
  let source: 'model' | 'fallback' | 'limit';
  if (over) {
    turn = emptyTurn(FREE_LIMIT_REPLY);
    source = 'limit';
  } else {
    const messages = buildChatMessages({
      persona: deps.persona,
      history: conversation,
      channel: input.channel,
      introduce,
      lead: {
        name: contact?.name,
        email: contact?.email,
        weddingDate: contact?.wedding_date,
        destination: contact?.destination,
        guestCount: contact?.guest_count,
        budget: contact?.budget,
        originCountry: profile?.origin_country,
        planningMode: profile?.planning_mode,
        profileName: input.profileName || contact?.profile_name,
        handoff: contact?.handoff,
      },
    });
    const budget = MODEL_DEADLINE_MS - elapsed();
    try {
      if (budget < 1_000) throw new Error(`no-time-for-model-${budget}`);
      turn = await deps.complete(messages, { timeoutMs: budget });
      source = 'model';
    } catch (error) {
      console.error('whatsapp model failed, sending fallback', errorText(error));
      turn = emptyTurn(fallbackReply(introduce));
      source = 'fallback';
    }
    turn = { ...turn, reply: ensureIntroduction(turn.reply, introduce) };
  }
  if (input.channel === 'sms') turn = { ...turn, reply: trimReply(turn.reply, SMS_REPLY_LIMIT) };
  if (!turn.reply.trim()) {
    console.error('whatsapp empty reply, sending fallback');
    turn = { ...turn, reply: fallbackReply(introduce) };
    source = 'fallback';
  }

  if (contact) await persistTurn(input, deps, contact, turn, conversation, over, Math.min(PERSIST_TIMEOUT_MS, RESPONSE_DEADLINE_MS - 1_000 - elapsed()));

  return { kind: 'message', text: turn.reply, source };
}

async function persistTurn(
  input: InboundMessage,
  deps: ReplyDeps,
  contact: WhatsappContact,
  turn: AssistantTurn,
  conversation: HistoryMessage[],
  over: boolean,
  budgetMs: number,
): Promise<void> {
  const status = turn.handoff || contact.handoff ? 'handed_off' : over ? 'limited' : 'chatting';
  const tasks: Promise<unknown>[] = [
    deps.saveLead(contact, turn, status),
    deps.insertOutbound(contact.id, turn.reply, input.channel),
    deps
      .upsertProfile({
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
      })
      .then((result) => {
        if (!result.ok) console.error('lead profile upsert failed', result.error);
      }),
  ];
  if (turn.handoff && !contact.handoff) {
    tasks.push(
      deps.notifyHandoff({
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
        history: [...conversation, { direction: 'out', body: turn.reply }],
      }),
    );
  }
  const all = Promise.allSettled(tasks).then((results) => {
    for (const result of results) {
      if (result.status === 'rejected') console.error('whatsapp persist failed', errorText(result.reason));
    }
  });
  // Bookkeeping only: wait briefly, then let it finish in the background if the platform allows.
  await bounded('persist-turn', () => all, Math.max(0, budgetMs), undefined);
  deps.defer?.(all);
}
