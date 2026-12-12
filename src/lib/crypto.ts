import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

/** Claim and thread tokens: base64url, 32 random bytes = 43 characters. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Deterministic 32-byte token, so a thread's relay address can be rebuilt for follow-ups. */
export function derivedToken(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value, 'utf8').digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Verify a Svix-signed webhook (Resend uses Svix). Secret is "whsec_<base64>".
 * Signed content is "<svix-id>.<svix-timestamp>.<raw body>".
 */
export function verifySvixSignature(
  secret: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  toleranceSeconds = 300,
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  const ts = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(ts)) return false;
  if (Math.abs(Date.now() / 1000 - ts) > toleranceSeconds) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(id + '.' + timestamp + '.' + body, 'utf8').digest('base64');
  return signature
    .split(' ')
    .map((part) => part.split(',')[1] ?? '')
    .some((candidate) => candidate.length > 0 && safeEqual(candidate, expected));
}
