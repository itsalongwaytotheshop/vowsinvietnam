import { createHash } from 'node:crypto';

/** `whatsapp:+614...` or `+614...` to E.164 with a leading plus. */
export function e164FromWhatsapp(value: string): string {
  const stripped = value.trim().replace(/^whatsapp:/i, '').replace(/[^\d+]/g, '');
  const digits = stripped.replace(/\+/g, '');
  return digits ? `+${digits}` : '';
}

/** E.164 or an already prefixed address to Twilio's `whatsapp:+E.164` form. */
export function ensureWhatsappAddress(value: string): string {
  const trimmed = value.trim();
  if (/^whatsapp:/i.test(trimmed)) {
    const number = e164FromWhatsapp(trimmed);
    return number ? `whatsapp:${number}` : trimmed;
  }
  const number = e164FromWhatsapp(trimmed);
  return number ? `whatsapp:${number}` : trimmed;
}

/** Lowercase hex SHA-256 of the E.164 number, including the leading plus. */
export function hashPhone(e164: string): string {
  return createHash('sha256').update(e164).digest('hex');
}

export type MessageChannel = 'whatsapp' | 'sms';

/** Twilio prefixes WhatsApp addresses with `whatsapp:`. Plain SMS arrives as bare E.164. */
export function channelFromAddress(value: string): MessageChannel {
  return /^\s*whatsapp:/i.test(value) ? 'whatsapp' : 'sms';
}

/** Address Twilio expects for this channel: `whatsapp:+E.164` or `+E.164`. */
export function addressForChannel(value: string, channel: MessageChannel): string {
  const number = e164FromWhatsapp(value);
  if (!number) return value.trim();
  return channel === 'whatsapp' ? `whatsapp:${number}` : number;
}
