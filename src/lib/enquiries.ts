import { briefSummaryLines, type CoupleProfile } from './couple';
import { serverEnv } from './server-env';

export const DEFAULT_REPLY_DOMAIN = 'reply.vowsinvietnam.com';

/** Vendor fields a couple's inbox may show. Never source_urls or source_notes. */
export const INBOX_VENDOR_COLUMNS = 'id,name,slug,category,city,region';

export interface InboxVendor {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  city: string | null;
  region: string | null;
}

export interface EnquiryThread {
  id: string;
  vendor_id: string;
  category_key: string | null;
  status: string;
  subject: string | null;
  channel: string;
  last_message_at: string | null;
  couple_unread: number;
  created_at: string;
}

export interface EnquiryMessage {
  id: string;
  thread_id: string;
  direction: 'couple_to_vendor' | 'vendor_to_couple' | 'system';
  body_text: string | null;
  channel: string;
  flagged: boolean;
  created_at: string;
}

export const THREAD_COLUMNS = 'id,vendor_id,category_key,status,subject,channel,last_message_at,couple_unread,created_at';
export const MESSAGE_COLUMNS = 'id,thread_id,direction,body_text,channel,flagged,created_at';

export const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft (not sent)',
  sent: 'Sent',
  delivered: 'Delivered',
  replied: 'Replied',
  shortlisted: 'Shortlisted',
  quoted: 'Quoted',
  booked: 'Booked',
  declined: 'Declined',
  archived: 'Archived',
};

export function replyDomain(): string {
  return serverEnv('RESEND_REPLY_DOMAIN') || DEFAULT_REPLY_DOMAIN;
}

export function relayAddress(token: string): string {
  return 'enquiry+' + token + '@' + replyDomain();
}

/**
 * Real email to vendors needs RESEND_API_KEY, RESEND_FROM and ENQUIRY_EMAIL_ENABLED=true.
 * The extra switch keeps vendor-facing email off until the owner turns it on.
 */
export function emailSendingStatus(): { enabled: true; apiKey: string; from: string } | { enabled: false; reason: string } {
  const apiKey = serverEnv('RESEND_API_KEY');
  const from = serverEnv('RESEND_FROM');
  if (!apiKey || !from) return { enabled: false, reason: 'Email delivery is not set up yet.' };
  if (serverEnv('ENQUIRY_EMAIL_ENABLED') !== 'true') return { enabled: false, reason: 'Email delivery to vendors is switched off for now.' };
  return { enabled: true, apiKey, from };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildEnquiryEmail(input: {
  vendorName: string;
  message: string;
  profile: CoupleProfile;
  first: boolean;
}): { text: string; html: string } {
  const brief = input.first && input.profile.consent_share_brief ? briefSummaryLines(input.profile) : [];
  const footer =
    'Reply to this email to answer the couple. Your reply goes to them through Vows in Vietnam (vowsinvietnam.com). ' +
    'Please keep pricing and booking details in this thread.';
  const textParts = [input.message.trim()];
  if (brief.length) textParts.push('Their wedding brief:\n' + brief.map((line) => '- ' + line).join('\n'));
  textParts.push('--\n' + footer);
  const text = textParts.join('\n\n');

  const paragraphs = input.message
    .trim()
    .split(/\n{2,}/)
    .map((p) => '<p style="margin:0 0 14px">' + escapeHtml(p).replace(/\n/g, '<br>') + '</p>')
    .join('');
  const briefHtml = brief.length
    ? '<div style="margin:18px 0;padding:14px 16px;background:#F5EFE6;border-left:3px solid #C4A257">' +
      '<p style="margin:0 0 8px;font-weight:600">Their wedding brief</p><ul style="margin:0;padding-left:18px">' +
      brief.map((line) => '<li>' + escapeHtml(line) + '</li>').join('') +
      '</ul></div>'
    : '';
  const html =
    '<div style="font-family:Inter,Arial,sans-serif;color:#143B2B;background:#FAF6F0;padding:24px;line-height:1.55">' +
    paragraphs +
    briefHtml +
    '<p style="margin:18px 0 0;font-size:13px;color:#3E564C;border-top:1px solid #C4A257;padding-top:12px">' +
    escapeHtml(footer) +
    '</p></div>';
  return { text, html };
}

export async function sendViaResend(input: {
  apiKey: string;
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
  threadId: string;
}): Promise<{ ok: true; id: string | null } | { ok: false; status: number }> {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + input.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        reply_to: input.replyTo,
        subject: input.subject,
        text: input.text,
        html: input.html,
        headers: { 'X-Entity-Ref-ID': input.threadId },
        tags: [{ name: 'kind', value: 'couple_enquiry' }],
      }),
    });
    if (!response.ok) return { ok: false, status: response.status };
    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: data.id ?? null };
  } catch {
    return { ok: false, status: 0 };
  }
}

/** Pull enquiry+<token>@... out of recipient lists. */
export function extractRelayToken(addresses: unknown[]): string | null {
  for (const entry of addresses) {
    const value = typeof entry === 'string' ? entry : typeof entry === 'object' && entry && 'email' in entry ? String((entry as { email: unknown }).email) : '';
    const match = /enquiry\+([A-Za-z0-9_-]{20,200})@/i.exec(value);
    if (match) return match[1];
  }
  return null;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Drop the quoted history under a reply so the inbox shows only the new message. */
export function stripQuotedReply(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    if (/^On .{4,200}wrote:\s*$/.test(line.trim())) break;
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(line.trim())) break;
    if (/^From:\s.+/.test(line.trim()) && out.length > 0 && out[out.length - 1].trim() === '') break;
    if (line.startsWith('>')) continue;
    out.push(line);
  }
  const cleaned = out.join('\n').trim();
  return (cleaned || text.trim()).slice(0, 20000);
}
