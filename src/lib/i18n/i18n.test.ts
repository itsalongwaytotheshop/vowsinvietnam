import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { VND_PER_AUD, formatMoney, formatMoneyInput, parseMoneyInput, roundAud, toAud } from './money.ts';
import { langFromRequest, parseLang, resolveVendorLang } from './lang.ts';

describe('money', () => {
  it('formats VND with Vietnamese or English grouping and no decimals', () => {
    assert.equal(formatMoney(15000000, 'VND', 'vi'), '15.000.000 ₫');
    assert.equal(formatMoney(15000000, 'VND', 'en'), '15,000,000 ₫');
    assert.equal(formatMoney(15000000.4, 'VND', 'vi'), '15.000.000 ₫');
  });
  it('parses what a vendor types', () => {
    assert.equal(parseMoneyInput('15.000.000', 'VND', 'vi'), '15000000');
    assert.equal(parseMoneyInput('15,000,000 ₫', 'VND', 'en'), '15000000');
    assert.equal(parseMoneyInput('1.500,50', 'AUD', 'vi'), '1500.50');
    assert.equal(parseMoneyInput('1,500.5', 'AUD', 'en'), '1500.5');
    assert.equal(parseMoneyInput('abc', 'VND', 'vi'), '');
  });
  it('formats the typed value for the box', () => {
    assert.equal(formatMoneyInput('15000000', 'VND', 'vi'), '15.000.000');
    assert.equal(formatMoneyInput('1500.5', 'AUD', 'en'), '1,500.5');
    assert.equal(formatMoneyInput('', 'VND', 'vi'), '');
  });
  it('converts to AUD at 18,146 VND per AUD for couples', () => {
    assert.equal(VND_PER_AUD, 18146);
    assert.equal(roundAud(toAud(15000000, "VND") ?? 0), 830);
    assert.equal(toAud(1500, 'AUD'), 1500);
    assert.equal(toAud(1, 'EUR'), null);
  });
});

describe('language', () => {
  const jar = (initial?: string) => {
    const store = new Map<string, string>(initial ? [['vv_lang', initial]] : []);
    return { get: (n: string) => (store.has(n) ? { value: store.get(n)! } : undefined), set: (n: string, v: string) => void store.set(n, v), store };
  };
  it('defaults to Vietnamese, honours the cookie and lets ?lang= win', () => {
    assert.equal(resolveVendorLang(new URL('https://x.test/claim/t'), jar()), 'vi');
    assert.equal(resolveVendorLang(new URL('https://x.test/claim/t'), jar('en')), 'en');
    const j = jar('en');
    assert.equal(resolveVendorLang(new URL('https://x.test/claim/t?lang=vi'), j), 'vi');
    assert.equal(j.store.get('vv_lang'), 'vi');
    assert.equal(resolveVendorLang(new URL('https://x.test/claim/t?lang=fr'), jar()), 'vi');
  });
  it('reads the language for API answers', () => {
    assert.equal(parseLang('en-AU'), 'en');
    assert.equal(langFromRequest(undefined, 'a=1; vv_lang=en'), 'en');
    assert.equal(langFromRequest('vi', 'vv_lang=en'), 'vi');
    assert.equal(langFromRequest(undefined, null), 'vi');
  });
});
