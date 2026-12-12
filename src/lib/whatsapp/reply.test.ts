import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INTRO_LINE, ensureIntroduction, needsIntroduction, type AssistantTurn, type HistoryMessage } from './prompt.ts';
import { RESPONSE_DEADLINE_MS, TWILIO_TIMEOUT_MS, cadenceWaitMs, replyToInbound, type ReplyDeps } from './reply.ts';
import type { WhatsappContact } from './store.ts';

const CONTACT: WhatsappContact = {
  id: '11111111-1111-4111-8111-111111111111',
  phone: '+61400111222',
  profile_name: 'Will',
  name: null,
  email: null,
  wedding_date: null,
  destination: null,
  guest_count: null,
  budget: null,
  status: 'chatting',
  handoff: false,
};

function turn(reply: string, extra: Partial<AssistantTurn> = {}): AssistantTurn {
  return {
    reply, handoff: false, handoffReason: '', name: '', email: '', weddingDate: '', destination: '',
    guestCount: '', budget: '', originCountry: '', planningMode: '', notes: '', plannerSummary: '', ...extra,
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** In-memory store mirroring Supabase: inbound is stored before history is read. */
function harness(options: {
  history?: HistoryMessage[];
  complete?: ReplyDeps['complete'];
  overrides?: Partial<ReplyDeps>;
}) {
  const rows: HistoryMessage[] = [...(options.history ?? [])];
  const sids = new Set<string>();
  const outbound: string[] = [];
  const profiles: unknown[] = [];
  const prompts: string[] = [];
  const deps: ReplyDeps = {
    persona: 'You are Linh.',
    upsertContact: async () => CONTACT,
    insertInbound: async ({ body, twilioSid, channel }) => {
      if (sids.has(twilioSid)) return 'duplicate';
      sids.add(twilioSid);
      rows.push({ direction: 'in', body, channel, at: new Date().toISOString() });
      return 'ok';
    },
    recentMessages: async () => rows.slice(-20),
    countInbound: async () => rows.filter((row) => row.direction === 'in').length,
    findProfile: async () => null,
    complete: async (messages, opts) => {
      prompts.push(messages[0].content);
      return options.complete ? options.complete(messages, opts) : turn('Lovely! Where in Vietnam are you thinking?');
    },
    saveLead: async () => {},
    insertOutbound: async (_id, body, channel) => {
      outbound.push(body);
      rows.push({ direction: 'out', body, channel, at: new Date().toISOString() });
    },
    upsertProfile: async (input) => {
      profiles.push(input);
      return { ok: true };
    },
    notifyHandoff: async () => 'logged',
    ...options.overrides,
  };
  return { deps, rows, outbound, profiles, prompts };
}

function inbound(body: string, sid: string, channel: 'whatsapp' | 'sms' = 'whatsapp') {
  return {
    messageSid: sid,
    from: channel === 'whatsapp' ? 'whatsapp:+61400111222' : '+61400111222',
    body,
    profileName: 'Will',
    channel,
    receivedAt: Date.now(),
  };
}

describe('VOW-33: the quick second message ("Australia") always gets a reply', () => {
  it('replies to a follow-up sent seconds after Linh’s first message', async () => {
    const h = harness({});
    const first = await replyToInbound(inbound("Hi, we're planning a wedding in Vietnam", 'SM1'), h.deps);
    const second = await replyToInbound(inbound('Australia', 'SM2'), h.deps);
    assert.equal(first.kind, 'message');
    assert.equal(second.kind, 'message');
    assert.equal(h.outbound.length, 2);
    assert.equal(h.profiles.length, 2);
  });

  it('answers inline with a fallback (never silence) when the model is slower than the deadline', async () => {
    const h = harness({
      complete: async (_messages, { timeoutMs }) => {
        await sleep(timeoutMs + 50); // the real client aborts at timeoutMs
        throw new Error('grok-fetch-timeout');
      },
    });
    const started = Date.now();
    // Arrived 7.5 s ago: the model gets only what is left of the 9.5 s budget, then we fall back.
    const result = await replyToInbound({ ...inbound('Australia', 'SM2'), receivedAt: Date.now() - 7_500 }, h.deps);
    assert.equal(result.kind, 'message');
    assert.ok(result.kind === 'message' && result.source === 'fallback');
    assert.ok(Date.now() - started < 3_500);
    assert.ok(Date.now() - started + 7_500 < RESPONSE_DEADLINE_MS);
    assert.equal(h.outbound.length, 1, 'the fallback is stored too');
  });

  it('still replies when the model throws, or the database is down or hangs', async () => {
    const throwing = harness({ complete: async () => { throw new Error('grok-500'); } });
    const a = await replyToInbound(inbound('Australia', 'SM3'), throwing.deps);
    assert.equal(a.kind, 'message');

    const down = harness({
      overrides: {
        upsertContact: async () => { throw new Error('supabase down'); },
      },
    });
    const b = await replyToInbound(inbound('Australia', 'SM4'), down.deps);
    assert.ok(b.kind === 'message' && b.source === 'model');

    const hanging = harness({
      overrides: { saveLead: () => new Promise<void>(() => {}), upsertProfile: () => new Promise(() => {}) },
    });
    const started = Date.now();
    const c = await replyToInbound(inbound('Australia', 'SM5'), hanging.deps);
    assert.equal(c.kind, 'message');
    assert.ok(Date.now() - started < 2_500, 'bookkeeping never holds the reply hostage');
  });

  it('stays silent only for a genuine Twilio redelivery of the same message', async () => {
    const h = harness({});
    await replyToInbound(inbound('Australia', 'SM6'), h.deps);
    const again = await replyToInbound(inbound('Australia', 'SM6'), h.deps);
    assert.equal(again.kind, 'silent');
  });

  it('keeps the whole webhook inside Twilio’s timeout, pause included', () => {
    assert.ok(RESPONSE_DEADLINE_MS + 1_000 < TWILIO_TIMEOUT_MS);
    const fast = cadenceWaitMs('Lovely!', 300, () => 0.5);
    assert.ok(fast >= 2_500 && fast <= 5_000, `pause ${fast}`);
    assert.equal(cadenceWaitMs('Lovely!', 6_000), 0, 'a slow model adds no extra wait');
    assert.ok(cadenceWaitMs('x'.repeat(2000), 0, () => 1) <= 5_000);
  });
});

describe('VOW-33: Linh introduces herself at the start', () => {
  it('introduces herself on a new WhatsApp chat even after an earlier SMS chat', async () => {
    const h = harness({
      history: [
        { direction: 'in', body: 'Hi', channel: 'sms', at: new Date().toISOString() },
        { direction: 'out', body: "Hi, I'm Linh. How can I help?", channel: 'sms', at: new Date().toISOString() },
      ],
      complete: async () => turn('Hi, thanks for reaching out! Where are you travelling from?'),
    });
    const result = await replyToInbound(inbound("Hi, we're planning a wedding in Vietnam", 'SM7'), h.deps);
    assert.ok(result.kind === 'message');
    assert.ok(result.text.startsWith(INTRO_LINE), result.text);
    assert.match(result.text, /Where are you travelling from\?$/);
    assert.match(h.prompts[0], /You MUST introduce yourself as Linh/);
  });

  it('does not reintroduce herself on the next message of the same chat', async () => {
    const h = harness({ complete: async () => turn('Lovely! Where in Vietnam are you thinking?') });
    await replyToInbound(inbound('Hi', 'SM8'), h.deps);
    const second = await replyToInbound(inbound('Australia', 'SM9'), h.deps);
    assert.ok(second.kind === 'message');
    assert.doesNotMatch(second.text, /I'm Linh/);
    assert.match(h.prompts[1], /already introduced yourself/);
  });

  it('opens with the intro even when the model is unavailable', async () => {
    const h = harness({ complete: async () => { throw new Error('grok-503'); } });
    const result = await replyToInbound(inbound('Hi', 'SM10'), h.deps);
    assert.ok(result.kind === 'message' && result.text.startsWith(INTRO_LINE));
  });

  it('needsIntroduction: per channel, and again after a day of silence', () => {
    const now = Date.parse('2026-12-12T09:05:18Z');
    assert.equal(needsIntroduction([], 'whatsapp', now), true);
    assert.equal(needsIntroduction([{ direction: 'out', body: "I'm Linh", channel: 'sms' }], 'whatsapp', now), true);
    assert.equal(
      needsIntroduction([{ direction: 'out', body: 'Hi', channel: 'whatsapp', at: '2026-12-12T09:05:10Z' }], 'whatsapp', now),
      false,
    );
    assert.equal(
      needsIntroduction([{ direction: 'out', body: 'Hi', channel: 'whatsapp', at: '2026-12-10T09:05:10Z' }], 'whatsapp', now),
      true,
    );
  });

  it('ensureIntroduction leaves a reply that already names Linh alone', () => {
    const own = "Hey! I'm Linh, lovely to meet you. Where are you based?";
    assert.equal(ensureIntroduction(own, true), own);
    assert.equal(ensureIntroduction('Where are you based?', false), 'Where are you based?');
    assert.equal(ensureIntroduction('Hello!', true), `${INTRO_LINE} Mind if I grab a few quick details from you before we get started?`);
  });
});
