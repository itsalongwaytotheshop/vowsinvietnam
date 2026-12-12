import { Resend } from 'resend';
import { serverEnv } from './env';
import type { HistoryMessage } from './prompt';

export interface HandoffNotice {
  contactId: string;
  phone: string;
  profileName: string;
  name: string;
  email: string;
  weddingDate: string;
  destination: string;
  guestCount: string;
  budget: string;
  reason: string;
  history: HistoryMessage[];
}

export async function notifyHandoff(notice: HandoffNotice): Promise<'sent' | 'logged'> {
  const apiKey = serverEnv('RESEND_API_KEY');
  const to = serverEnv('HANDOFF_EMAIL');
  if (!apiKey || !to) {
    logHandoff(notice);
    return 'logged';
  }

  const from = serverEnv('RESEND_FROM') || 'Vows in Vietnam <hello@vowsinvietnam.com>';
  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send(
    {
      from,
      to: [to],
      replyTo: notice.email || 'hello@vowsinvietnam.com',
      subject: handoffSubject(notice),
      html: handoffHtml(notice),
      text: handoffText(notice),
    },
    { idempotencyKey: `whatsapp-handoff/${notice.contactId}` },
  );

  if (error) {
    console.error('whatsapp handoff email failed', error.message);
    logHandoff(notice);
    return 'logged';
  }

  console.info('whatsapp handoff emailed', data?.id ?? notice.contactId);
  return 'sent';
}

function logHandoff(notice: HandoffNotice): void {
  console.info('whatsapp handoff', {
    contactId: notice.contactId,
    phone: notice.phone,
    name: notice.name || notice.profileName,
    email: notice.email,
    weddingDate: notice.weddingDate,
    destination: notice.destination,
    guestCount: notice.guestCount,
    budget: notice.budget,
    reason: notice.reason,
  });
}

function handoffSubject(notice: HandoffNotice): string {
  const who = notice.name || notice.profileName || 'a couple';
  return `WhatsApp handoff: ${who}`.slice(0, 120);
}

function detailLines(notice: HandoffNotice): Array<[string, string]> {
  return [
    ['Phone', notice.phone],
    ['Profile name', notice.profileName],
    ['Name', notice.name],
    ['Email', notice.email],
    ['Wedding date', notice.weddingDate],
    ['Destination', notice.destination],
    ['Guest count', notice.guestCount],
    ['Budget', notice.budget],
    ['Why', notice.reason || 'The assistant flagged this chat for a person.'],
  ];
}

function handoffText(notice: HandoffNotice): string {
  const lines = [
    'Linh flagged a WhatsApp chat for a person to follow up.',
    '',
    ...detailLines(notice).map(([label, value]) => `${label}: ${value || '—'}`),
    '',
    'Recent messages:',
    ...recentLines(notice.history),
    '',
    'Enquiry form: https://vowsinvietnam.com/enquire',
  ];
  return lines.join('\n');
}

function handoffHtml(notice: HandoffNotice): string {
  const rows = detailLines(notice)
    .map(
      ([label, value]) =>
        `<tr><th align="left" style="padding:4px 12px 4px 0;">${escapeHtml(label)}</th><td>${escapeHtml(value || '—')}</td></tr>`,
    )
    .join('');
  const messages = recentLines(notice.history)
    .map((line) => `<p style="margin:0 0 8px;">${escapeHtml(line)}</p>`)
    .join('');
  return `<!DOCTYPE html>
<html lang="en">
  <body style="font-family:Georgia,serif;color:#2c2a27;line-height:1.5;">
    <h1 style="font-size:22px;">WhatsApp handoff</h1>
    <p>Linh flagged this chat for a person to follow up. Reply on WhatsApp from the business number, or by email if they left one.</p>
    <table>${rows}</table>
    <h2 style="font-size:18px;">Recent messages</h2>
    ${messages || '<p>No message text stored.</p>'}
    <p><a href="https://vowsinvietnam.com/enquire">Open the enquiry form</a></p>
  </body>
</html>`;
}

function recentLines(history: HistoryMessage[]): string[] {
  return history.slice(-6).map((message) => {
    const who = message.direction === 'in' ? 'Couple' : 'Linh';
    return `${who}: ${message.body.replace(/\s+/g, ' ').trim().slice(0, 500)}`;
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
