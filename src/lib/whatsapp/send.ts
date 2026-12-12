import { serverEnv } from './env';
import { addressForChannel, type MessageChannel } from './phone';

/**
 * Send a reply over the same channel the couple wrote on.
 * WhatsApp uses the `whatsapp:` prefix on both ends; SMS uses bare E.164.
 * The business number is the same Twilio number for both.
 */
export async function sendChannelMessage(input: {
  to: string;
  body: string;
  channel: MessageChannel;
}): Promise<boolean> {
  const accountSid = serverEnv('TWILIO_ACCOUNT_SID');
  const authToken = serverEnv('TWILIO_AUTH_TOKEN');
  const from =
    input.channel === 'sms'
      ? serverEnv('TWILIO_SMS_FROM') || serverEnv('TWILIO_WHATSAPP_FROM')
      : serverEnv('TWILIO_WHATSAPP_FROM');
  if (!accountSid || !authToken || !from) {
    console.error('twilio rest send skipped, missing Twilio sender env', input.channel);
    return false;
  }

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        From: addressForChannel(from, input.channel),
        To: addressForChannel(input.to, input.channel),
        Body: input.body,
      }),
    },
  );

  if (!response.ok) {
    console.error('twilio rest send failed', input.channel, response.status);
    return false;
  }
  return true;
}

/** Kept for callers that only send WhatsApp. */
export async function sendWhatsappMessage(input: { to: string; body: string }): Promise<boolean> {
  return sendChannelMessage({ ...input, channel: 'whatsapp' });
}
