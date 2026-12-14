import { createHmac } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { serverEnv } from './server-env';

/**
 * Tells William's sign-up alert routine that a vendor submitted the claim form.
 * Only listing identity goes out: no contact details and no form answers.
 */
export interface VendorSignupNotification {
  submission_id: string;
  vendor_id: string;
  vendor_slug: string | null;
  vendor_name: string | null;
  category: string | null;
  city?: string | null;
  region?: string | null;
  submitted_at: string;
  language?: string | null;
  /** True for the hidden test vendors (slug test-william-*), so the alert can say it is a test. */
  is_test?: boolean;
}

export const VENDOR_SIGNUP_WEBHOOK_TIMEOUT_MS = 3000;

/**
 * Stripe-style signature over the exact body string that is sent:
 * "t=<unix seconds>,v1=<lowercase hex HMAC-SHA256(secret, `${t}.${rawBody}`)>".
 */
export function signWebhookBody(secret: string, rawBody: string, timestampSeconds: number): string {
  const t = Math.floor(timestampSeconds);
  const v1 = createHmac('sha256', secret).update(`${t}.${rawBody}`, 'utf8').digest('hex');
  return `t=${t},v1=${v1}`;
}

/** POSTs the event. Never throws: failures are logged without the secret or the URL. */
export async function sendVendorSignupNotification(info: VendorSignupNotification): Promise<void> {
  const url = serverEnv('VENDOR_SIGNUP_WEBHOOK_URL');
  const secret = serverEnv('VENDOR_SIGNUP_WEBHOOK_SECRET');
  if (!url || !secret) {
    console.warn('vendor signup webhook not configured; skipping', info.submission_id);
    return;
  }
  const payload: Record<string, unknown> = { event: 'vendor.signup' };
  for (const [key, value] of Object.entries(info)) {
    if (value !== undefined && value !== null && value !== '') payload[key] = value;
  }
  const rawBody = JSON.stringify(payload);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Vows-Signature': signWebhookBody(secret, rawBody, Date.now() / 1000),
      },
      body: rawBody,
      signal: AbortSignal.timeout(VENDOR_SIGNUP_WEBHOOK_TIMEOUT_MS),
    });
    if (response.ok) {
      console.info('vendor signup webhook delivered', response.status, info.submission_id);
    } else {
      let detail = '';
      try {
        detail = (await response.text()).slice(0, 300).split(secret).join('[redacted]');
      } catch {
        // Ignore body read errors.
      }
      console.error('vendor signup webhook rejected', response.status, info.submission_id, detail);
    }
  } catch (error) {
    const name = error instanceof Error ? error.name : 'error';
    console.error('vendor signup webhook failed', name, info.submission_id);
  }
}

/**
 * Starts the webhook call without letting it break the vendor's submission.
 * On Vercel, waitUntil keeps it running after the response is sent, so the vendor is not slowed.
 * Elsewhere (no waitUntil context) it is awaited, bounded by the 3 s timeout.
 */
export async function notifyVendorSignup(info: VendorSignupNotification): Promise<void> {
  const work = sendVendorSignupNotification(info).catch(() => {});
  // waitUntil() silently does nothing when there is no Vercel request context,
  // so check for the context's waitUntil before relying on it.
  const context = (globalThis as Record<symbol, { get?: () => { waitUntil?: unknown } } | undefined>)[
    Symbol.for('@vercel/request-context')
  ]?.get?.();
  if (typeof context?.waitUntil === 'function') {
    try {
      waitUntil(work);
      return;
    } catch {
      // Fall through and await instead.
    }
  }
  await work;
}
