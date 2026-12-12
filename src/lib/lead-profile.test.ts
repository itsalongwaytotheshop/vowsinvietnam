import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isReadyForHandoff,
  mergeLeadProfile,
  normalizePhone,
  normalizePlanningMode,
  parseGuestCount,
  upsertWeddingLeadProfile,
  type LeadProfileRow,
} from './lead-profile.ts';

function row(overrides: Partial<LeadProfileRow> = {}): LeadProfileRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    phone: '+61400111222', email: null, couple_names: null, origin_country: null,
    preferred_destination: null, approximate_date: null, guest_count: null, budget_range: null,
    currency: null, planning_mode: 'undecided', ceremony_type: null, notes: null, planner_summary: null,
    source_channels: ['whatsapp'], whatsapp_contact_id: null, handoff_status: 'collecting', profile_json: {},
    ...overrides,
  };
}

describe('normalisers', () => {
  it('normalises phones, planning modes and guest counts', () => {
    assert.equal(normalizePhone('whatsapp:+61 400 111 222'), '+61400111222');
    assert.equal(normalizePhone('0400 111 222'), '+61400111222');
    assert.equal(normalizePhone('12345'), null);
    assert.equal(normalizePlanningMode('Build it ourselves & book our own vendors'), 'diy_self_book');
    assert.equal(normalizePlanningMode('full_planner'), 'full_planner');
    assert.equal(normalizePlanningMode('a mix of both'), 'hybrid');
    assert.equal(normalizePlanningMode('we want a planner to handle everything'), 'full_planner');
    assert.equal(normalizePlanningMode('not sure yet'), 'undecided');
    assert.equal(normalizePlanningMode(''), null);
    assert.equal(parseGuestCount('51-80'), 51);
    assert.equal(parseGuestCount('about 60 people'), 60);
    assert.equal(parseGuestCount(42), 42);
    assert.equal(parseGuestCount('lots'), null);
  });
});

describe('mergeLeadProfile', () => {
  it('creates a new profile with the source channel and lowercased email', () => {
    const patch = mergeLeadProfile(null, { source_channel: 'web_enquire', email: 'Sam@Test.DEV', couple_names: 'Sam & Alex' });
    assert.equal(patch.email, 'sam@test.dev');
    assert.deepEqual(patch.source_channels, ['web_enquire']);
    assert.equal(patch.handoff_status, undefined);
  });

  it('keeps existing values when input is empty, merges channels without duplicates, appends notes', () => {
    const existing = row({ couple_names: 'Sam', notes: 'Lanterns', source_channels: ['whatsapp'] });
    const patch = mergeLeadProfile(existing, {
      source_channel: 'whatsapp', couple_names: '', notes: 'Lanterns', preferred_destination: 'Hoi An',
    });
    assert.equal('couple_names' in patch, false);
    assert.equal('source_channels' in patch, false);
    assert.equal('notes' in patch, false);
    assert.equal(patch.preferred_destination, 'Hoi An');
    const second = mergeLeadProfile(existing, { source_channel: 'calculator', notes: 'Legal wedding at home' });
    assert.deepEqual(second.source_channels, ['whatsapp', 'calculator']);
    assert.equal(second.notes, 'Lanterns\nLegal wedding at home');
  });

  it('never downgrades a decided planning mode to undecided', () => {
    const patch = mergeLeadProfile(row({ planning_mode: 'diy_self_book' }), { source_channel: 'sms', planning_mode: 'undecided' });
    assert.equal('planning_mode' in patch, false);
    const changed = mergeLeadProfile(row({ planning_mode: 'diy_self_book' }), { source_channel: 'sms', planning_mode: 'hybrid' });
    assert.equal(changed.planning_mode, 'hybrid');
  });

  it('marks ready_for_handoff once the core basics are in, and never moves back from handed_off', () => {
    const full = {
      source_channel: 'whatsapp' as const, couple_names: 'Sam & Alex', preferred_destination: 'Hoi An',
      approximate_date: 'March 2027', guest_count: '40',
    };
    assert.equal(mergeLeadProfile(row(), full).handoff_status, 'ready_for_handoff');
    assert.equal('handoff_status' in mergeLeadProfile(row({ handoff_status: 'handed_off' }), full), false);
    assert.equal(isReadyForHandoff({ phone: '+61400111222', couple_names: 'Sam' }), false);
  });
});

describe('upsertWeddingLeadProfile', () => {
  it('needs a phone or email and is fail-soft', async () => {
    const client = { url: 'https://x.test', serviceKey: 'k', fetch: (async () => { throw new Error('down'); }) as typeof fetch };
    assert.deepEqual(await upsertWeddingLeadProfile(client, { source_channel: 'sms' }), { ok: false, error: 'no-contact' });
    const failed = await upsertWeddingLeadProfile(client, { source_channel: 'sms', phone: '+61400111222' });
    assert.equal(failed.ok, false);
    assert.deepEqual(await upsertWeddingLeadProfile(null, { source_channel: 'sms', phone: '+61400111222' }), { ok: false, error: 'unconfigured' });
  });

  it('patches the matching row by phone', async () => {
    const calls: { method: string; url: string; body?: string }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ method: init.method ?? 'GET', url, body: init.body as string | undefined });
      if ((init.method ?? 'GET') === 'GET') return new Response(JSON.stringify([row()]), { status: 200 });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const result = await upsertWeddingLeadProfile(
      { url: 'https://x.test', serviceKey: 'k', fetch: fake },
      { source_channel: 'sms', phone: '+61400111222', origin_country: 'Brisbane, Australia' },
    );
    assert.equal(result.ok, true);
    assert.equal(calls[0].method, 'GET');
    assert.match(decodeURIComponent(calls[0].url), /phone\.eq\."\+61400111222"/);
    assert.equal(calls[1].method, 'PATCH');
    const body = JSON.parse(calls[1].body ?? '{}');
    assert.equal(body.origin_country, 'Brisbane, Australia');
    assert.deepEqual(body.source_channels, ['whatsapp', 'sms']);
  });
});
