import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  EXCLUSIONS_NOTE,
  RANGE_FRACTION,
  TIERS,
  TIER_GUESTS,
  convertFromUsd,
  estimateWedding,
  normalizeInput,
  referenceMonth,
  roundHundred,
  tierEstimate,
  tierTable,
} from './calculator';
import { COST_ANSWER } from './site-facts';
import { DESTINATION_SLUGS } from '../config';
import { PRICE_BOOK } from '../data/price-book';
import { PRESETS, DEFAULT_PRESET_ID } from '../data/presets';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string) => readFileSync(root + path, 'utf8');
const aud = (usd: number) => convertFromUsd(usd, 'AUD');
const near = (actual: number, target: number, tolerance = 0.03) =>
  expect(Math.abs(actual - target) / target, actual + ' vs ' + target).toBeLessThanOrEqual(tolerance);

/** Audit targets, 13 December 2026: A$ wedding-day totals, Hoi An, shoulder month. */
const TARGETS_AUD: Record<number, [number, number, number]> = {
  20: [5200, 12400, 34000],
  40: [6600, 15300, 40100],
  60: [8000, 18400, 46800],
  100: [11300, 25200, 62500],
};

describe('no flights or accommodation', () => {
  it('has no travel or accommodation line in the price book', () => {
    for (const line of PRICE_BOOK) {
      expect(line.id + ' ' + line.label).not.toMatch(/flight|airfare|accommodation|hotel|room|stay|lodging|villa night/i);
    }
  });

  it('ignores flight or room lines sent by a visitor', () => {
    const input = normalizeInput({
      guests: 40,
      lines: [
        { id: 'flights', enabled: true, level: 'mid' },
        { id: 'room', enabled: true, level: 'mid' },
        { id: 'accommodation', enabled: true, level: 'premium', quoteUsd: 9000 },
      ],
    });
    expect(input.lines.map((line) => line.id)).not.toContain('flights');
    expect(input.lines.map((line) => line.id)).not.toContain('room');
    expect(input.lines.map((line) => line.id)).not.toContain('accommodation');
  });

  it('says so wherever a total appears', () => {
    expect(EXCLUSIONS_NOTE).toMatch(/Excludes flights and accommodation/);
  });

  it('no longer carries the old costRange planning ranges in destination records', () => {
    for (const file of readdirSync(root + 'src/content/destinations')) {
      expect(read('src/content/destinations/' + file)).not.toMatch(/costRange/);
    }
  });
});

describe('recalibrated price book (13 December 2026)', () => {
  it('uses the audited Mid rates', () => {
    const mid = Object.fromEntries(PRICE_BOOK.map((line) => [line.id, line.typical]));
    expect(mid).toMatchObject({
      venue: 2800, food: 50, drinks: 38, photo: 700, flowers: 500, music: 450,
      celebrant: 420, hair: 245, welcome: 25, brunch: 18, transfers: 6, planner: 1200,
    });
    expect(PRICE_BOOK.find((line) => line.id === 'planner')!.low).toBe(0);
  });

  it('keeps the welcome dinner and farewell brunch off in every preset', () => {
    for (const preset of PRESETS) {
      expect(preset.lines.welcome.enabled, preset.id).toBe(false);
      expect(preset.lines.brunch.enabled, preset.id).toBe(false);
    }
  });

  it('shows a band of about plus or minus 15%', () => {
    expect(RANGE_FRACTION).toBe(0.15);
  });
});

describe('reference tiers match the audit targets', () => {
  for (const guests of TIER_GUESTS) {
    it(guests + ' guests in Hoi An, shoulder month', () => {
      const [local, resort, luxury] = TARGETS_AUD[guests];
      near(aud(tierEstimate('local', guests, 'hoi-an').pointUsd), local);
      near(aud(tierEstimate('resort', guests, 'hoi-an').pointUsd), resort);
      near(aud(tierEstimate('luxury', guests, 'hoi-an').pointUsd), luxury);
    });
  }

  it('puts 40 guests Mid / resort at about A$15.3k, and A$16.8k with a welcome dinner', () => {
    const month = referenceMonth('hoi-an');
    const base = normalizeInput({ guests: 40, destination: 'hoi-an', month, preset: 'resort' });
    const plain = estimateWedding(base);
    const withWelcome = estimateWedding({
      ...base,
      lines: base.lines.map((line) => (line.id === 'welcome' ? { ...line, enabled: true } : line)),
    });
    near(aud(plain.pointUsd), 15300, 0.02);
    near(aud(withWelcome.pointUsd), 16800, 0.02);
  });

  it('keeps the calculator default (Resort wedding, 40 guests, Hoi An, March) near A$16k, not the old A$36k', () => {
    const estimate = estimateWedding({});
    expect(estimate.input.preset).toBe(DEFAULT_PRESET_ID);
    expect(estimate.input.guests).toBe(40);
    near(aud(estimate.pointUsd), 16000, 0.04);
    expect(aud(estimate.highUsd)).toBeLessThan(20000);
  });

  it('gives every destination a sensible, ordered table', () => {
    for (const slug of DESTINATION_SLUGS) {
      const rows = tierTable(slug);
      expect(rows.map((row) => row.guests)).toEqual([...TIER_GUESTS]);
      for (const row of rows) {
        const [local, resort, luxury] = row.cells.map((cell) => cell.pointUsd);
        expect(local).toBeLessThan(resort);
        expect(resort).toBeLessThan(luxury);
        expect(row.cells.map((cell) => cell.tier)).toEqual(TIERS.map((tier) => tier.id));
        for (const cell of row.cells) expect(cell.calculatorUrl).toMatch(/^\/calculator\?destination=/);
      }
      const resort40 = aud(rows[1].cells[1].pointUsd);
      expect(resort40, slug).toBeGreaterThan(13000);
      expect(resort40, slug).toBeLessThan(20000);
    }
  });

  it('opens the same number in the calculator as the destination table shows', () => {
    const cell = tierEstimate('resort', 40, 'phu-quoc');
    const params = new URL('https://x' + cell.calculatorUrl).searchParams;
    const again = estimateWedding({
      guests: Number(params.get('guests')),
      destination: params.get('destination'),
      month: Number(params.get('month')),
      preset: params.get('preset'),
    });
    expect(again.pointUsd).toBe(cell.pointUsd);
  });
});

describe('site copy and Linh quote the calculator', () => {
  const phrase = (usd: number) => 'USD ' + roundHundred(usd).toLocaleString('en-US') + ' (A$' + roundHundred(aud(usd)).toLocaleString('en-US');

  it("Linh's persona uses the recalibrated tier figures", () => {
    const persona = read('src/lib/assistant/persona.md');
    for (const guests of TIER_GUESTS) {
      for (const tier of TIERS) {
        expect(persona).toContain(phrase(tierEstimate(tier.id, guests, 'hoi-an').pointUsd));
      }
    }
    expect(persona).toMatch(/exclude|never flights or accommodation/i);
    expect(persona).not.toMatch(/USD 7,000|USD 22,000|38,000/);
  });

  it('the FAQ cost answer is built from the calculator', () => {
    expect(COST_ANSWER).toContain(phrase(tierEstimate('resort', 40, 'hoi-an').pointUsd));
    expect(COST_ANSWER).toMatch(/excluding flights and accommodation/);
  });

  it('the cost guide and sample budgets carry the tier table', () => {
    for (const post of ['vietnam-wedding-cost-guide', 'vietnam-wedding-sample-budgets']) {
      const body = read('src/content/blog/' + post + '.md');
      for (const row of tierTable('hoi-an')) {
        expect(body).toContain('| ' + row.guests + ' | USD ' + row.cells[0].pointUsd.toLocaleString('en-US'));
      }
    }
  });

  it('leaves none of the old inflated figures anywhere in src', () => {
    const stale = [
      /USD 7,000/, /USD 22,000/, /22,000 to 38,000/, /20,500 to 30,700/, /18,600 to 27,900/, /36,000 to 53,900/,
      /32,700 to 49,000/, /under USD 40,000/, /A\$28k/, /A\$42k/, /28,000\s*[–-]\s*42,000/, /Resort weekend/,
    ];
    const walk = (dir: string): string[] =>
      readdirSync(root + dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? entry.name === 'assets' ? [] : walk(dir + '/' + entry.name)
          : /\.(ts|astro|md|json)$/.test(entry.name) && !entry.name.endsWith('.spec.ts') ? [dir + '/' + entry.name] : [],
      );
    for (const file of walk('src')) {
      const text = read(file);
      for (const pattern of stale) expect(text, file + ' ' + pattern).not.toMatch(pattern);
    }
  });
});
