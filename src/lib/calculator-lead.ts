import { DESTINATION_SLUGS, type DestinationSlug } from '../config';
import { isCurrencyCode, type CurrencyCode } from '../data/exchange-rates';
import { estimateWedding, storedEstimate, type CalculatorInput } from './calculator';
import { monthName, monthNumber } from '../data/seasons';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_BODY_CHARS = 20_000;

export interface LeadInsert {
  name: string | null;
  email: string;
  marketing_opt_in: boolean;
  estimate: ReturnType<typeof storedEstimate>;
  destination: string;
  guests: number;
  month: string;
  input: CalculatorInput;
}

export type LeadResult =
  | { ok: true; row: LeadInsert }
  | { ok: false; status: number; error: string };

function cleanName(value: unknown): { name: string | null } | { error: string } {
  if (value == null || value === '') return { name: null };
  if (typeof value !== 'string') return { error: 'Name should be text.' };
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return { name: null };
  return { name: cleaned.slice(0, 200) };
}

function readMonth(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 12) return value;
  if (typeof value === 'string') return monthNumber(value) ?? null;
  return null;
}

export function validateLead(body: unknown): LeadResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'Please check the form and try again.' };
  }
  const record = body as Record<string, unknown>;
  const honeypot = record.company_website;
  if (typeof honeypot === 'string' && honeypot.trim()) {
    return { ok: false, status: 400, error: 'Please check the form and try again.' };
  }

  if (typeof record.email !== 'string') {
    return { ok: false, status: 400, error: 'Add an email address to see the estimate.' };
  }
  const email = record.email.trim().toLowerCase();
  if (!email || email.length > 320 || !EMAIL.test(email)) {
    return { ok: false, status: 400, error: 'That email doesn’t look complete.' };
  }

  const nameResult = cleanName(record.name);
  if ('error' in nameResult) return { ok: false, status: 400, error: nameResult.error };

  if (record.marketing_opt_in != null && typeof record.marketing_opt_in !== 'boolean') {
    return { ok: false, status: 400, error: 'Please check the form and try again.' };
  }

  if (typeof record.destination !== 'string' || !(DESTINATION_SLUGS as readonly string[]).includes(record.destination)) {
    return { ok: false, status: 400, error: 'Choose a destination in Vietnam.' };
  }
  const month = readMonth(record.month);
  if (!month) return { ok: false, status: 400, error: 'Choose a month.' };

  const guests = typeof record.guests === 'number' ? record.guests : Number(record.guests);
  if (!Number.isInteger(guests) || guests < 2 || guests > 200) {
    return { ok: false, status: 400, error: 'Guest count should be between 2 and 200.' };
  }

  if (typeof record.currency !== 'string' || !isCurrencyCode(record.currency)) {
    return { ok: false, status: 400, error: 'Choose a currency.' };
  }

  if (!Array.isArray(record.lines)) {
    return { ok: false, status: 400, error: 'Please check the form and try again.' };
  }

  const nights = typeof record.nights === 'number' ? record.nights : Number(record.nights);
  const estimate = estimateWedding({
    guests,
    destination: record.destination as DestinationSlug,
    month,
    nights: Number.isInteger(nights) ? nights : 3,
    preset: typeof record.preset === 'string' ? record.preset : 'resort',
    currency: record.currency as CurrencyCode,
    includeTax: record.includeTax === true,
    lines: record.lines,
  });
  const stored = storedEstimate(estimate);
  if (JSON.stringify(stored).length > MAX_BODY_CHARS) {
    return { ok: false, status: 400, error: 'That estimate is too large to save.' };
  }

  return {
    ok: true,
    row: {
      name: nameResult.name,
      email,
      marketing_opt_in: record.marketing_opt_in === true,
      estimate: stored,
      destination: estimate.input.destination,
      guests: estimate.input.guests,
      month: monthName(estimate.input.month),
      input: estimate.input,
    },
  };
}
