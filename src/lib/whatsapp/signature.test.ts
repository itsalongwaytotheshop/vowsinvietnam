import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import { formParams, isValidTwilioSignature, twilioWebhookUrl } from './signature.ts';

const AUTH_TOKEN = '12345';
const URL = 'https://vowsinvietnam.com/api/whatsapp/webhook';
const PARAMS = {
  Body: 'Hello from Sydney',
  From: 'whatsapp:+61400111222',
  MessageSid: 'SM123',
  To: 'whatsapp:+14155238886',
};

function sign(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
}

describe('twilio signature', () => {
  it('accepts a signature built the way Twilio signs form posts', () => {
    const signature = sign(AUTH_TOKEN, URL, PARAMS);
    assert.equal(
      isValidTwilioSignature({ authToken: AUTH_TOKEN, signature, url: URL, params: PARAMS }),
      true,
    );
  });

  it('rejects a tampered body, a different url, and a bad signature', () => {
    const signature = sign(AUTH_TOKEN, URL, PARAMS);
    assert.equal(
      isValidTwilioSignature({
        authToken: AUTH_TOKEN,
        signature,
        url: URL,
        params: { ...PARAMS, Body: 'Hello from Melbourne' },
      }),
      false,
    );
    assert.equal(
      isValidTwilioSignature({
        authToken: AUTH_TOKEN,
        signature,
        url: 'https://preview.example/api/whatsapp/webhook',
        params: PARAMS,
      }),
      false,
    );
    assert.equal(
      isValidTwilioSignature({
        authToken: AUTH_TOKEN,
        signature: `${signature.slice(0, -1)}A`,
        url: URL,
        params: PARAMS,
      }),
      false,
    );
  });

  it('rejects a missing signature or a missing auth token', () => {
    const signature = sign(AUTH_TOKEN, URL, PARAMS);
    assert.equal(isValidTwilioSignature({ authToken: AUTH_TOKEN, signature: null, url: URL, params: PARAMS }), false);
    assert.equal(isValidTwilioSignature({ authToken: '', signature, url: URL, params: PARAMS }), false);
    assert.equal(isValidTwilioSignature({ authToken: undefined, signature, url: URL, params: PARAMS }), false);
  });

  it('reads the public host from forwarded headers', () => {
    const request = new Request('http://internal.local/api/whatsapp/webhook?foo=1', {
      headers: {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'vowsinvietnam.com, internal.local',
        host: 'internal.local',
      },
    });
    assert.equal(twilioWebhookUrl(request), 'https://vowsinvietnam.com/api/whatsapp/webhook?foo=1');
  });

  it('parses the form body Twilio posts', () => {
    const params = formParams('Body=Hello+there&From=whatsapp%3A%2B61400111222&MessageSid=SM1');
    assert.deepEqual(params, {
      Body: 'Hello there',
      From: 'whatsapp:+61400111222',
      MessageSid: 'SM1',
    });
  });
});
