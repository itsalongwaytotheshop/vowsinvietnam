import twilio from 'twilio';

export function formParams(body: string): Record<string, string> {
  const params = new URLSearchParams(body);
  const out: Record<string, string> = {};
  for (const [key, value] of params.entries()) out[key] = value;
  return out;
}

/**
 * Public URL Twilio signed. Prefer the forwarded host so the check matches
 * the webhook configured on the sender, not the internal function URL.
 */
export function twilioWebhookUrl(request: Request): string {
  const url = new URL(request.url);
  const forwardedProto = firstHeader(request, 'x-forwarded-proto');
  const forwardedHost = firstHeader(request, 'x-forwarded-host');
  const host = forwardedHost || request.headers.get('host') || url.host;
  const proto = forwardedProto || url.protocol.replace(/:$/, '');
  return `${proto}://${host}${url.pathname}${url.search}`;
}

export function isValidTwilioSignature(options: {
  authToken: string | undefined;
  signature: string | null;
  url: string;
  params: Record<string, string>;
}): boolean {
  const { authToken, signature, url, params } = options;
  if (!authToken || !signature) return false;
  try {
    return twilio.validateRequest(authToken, signature, url, params);
  } catch {
    return false;
  }
}

function firstHeader(request: Request, name: string): string {
  return request.headers.get(name)?.split(',')[0]?.trim() || '';
}
