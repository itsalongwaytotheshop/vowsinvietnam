import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addressForChannel, channelFromAddress, e164FromWhatsapp } from './phone.ts';
import { SMS_REPLY_LIMIT, buildChatMessages } from './prompt.ts';

describe('channel detection', () => {
  it('treats whatsapp: addresses as WhatsApp and bare numbers as SMS', () => {
    assert.equal(channelFromAddress('whatsapp:+61400111222'), 'whatsapp');
    assert.equal(channelFromAddress('WhatsApp:+61400111222'), 'whatsapp');
    assert.equal(channelFromAddress('+61400111222'), 'sms');
    assert.equal(channelFromAddress('+19807802622'), 'sms');
  });

  it('normalises both forms to the same E.164 number', () => {
    assert.equal(e164FromWhatsapp('whatsapp:+61400111222'), '+61400111222');
    assert.equal(e164FromWhatsapp('+61400111222'), '+61400111222');
  });

  it('addresses replies on the channel the message arrived on', () => {
    assert.equal(addressForChannel('whatsapp:+19807802622', 'sms'), '+19807802622');
    assert.equal(addressForChannel('+19807802622', 'whatsapp'), 'whatsapp:+19807802622');
    assert.equal(addressForChannel('whatsapp:+61400111222', 'sms'), '+61400111222');
    assert.equal(addressForChannel('+61400111222', 'whatsapp'), 'whatsapp:+61400111222');
  });
});

describe('sms prompt', () => {
  it('asks for short replies on SMS only', () => {
    const sms = buildChatMessages({ persona: 'P', history: [{ direction: 'in', body: 'Hi' }], channel: 'sms' });
    const wa = buildChatMessages({ persona: 'P', history: [{ direction: 'in', body: 'Hi' }], channel: 'whatsapp' });
    const plain = buildChatMessages({ persona: 'P', history: [{ direction: 'in', body: 'Hi' }] });
    assert.match(sms[0].content, new RegExp(`SMS text message.*${SMS_REPLY_LIMIT}`));
    assert.doesNotMatch(wa[0].content, /SMS text message/);
    assert.doesNotMatch(plain[0].content, /SMS text message/);
  });
});
