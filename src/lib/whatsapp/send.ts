import { serverEnv } from './env';
import { ensureWhatsappAddress } from './phone';

export async function sendWhatsappMessage(input: { to: string; body: string }): Promise<boolean> {
  const accountSid = serverEnv('TWILIO_ACCOUNT_SID');
  const authToken = serverEnv('TWILIO_AUTH_TOKEN');
  const from = serverEnv('TWILIO_WHATSAPP_FROM');
  if (!accountSid || !authToken || !from) {
    console.error('whatsapp rest send skipped, missing Twilio sender env');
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
        From: ensureWhatsappAddress(from),
        To: ensureWhatsappAddress(input.to),
        Body: input.body,
      }),
    },
  );

  if (!response.ok) {
    console.error('whatsapp rest send failed', response.status);
    return false;
  }
  return true;
}
