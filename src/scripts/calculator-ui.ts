import { EXCHANGE_RATES, currencyForLocale, isCurrencyCode, type CurrencyCode } from '../data/exchange-rates';
import { PRICE_BOOK } from '../data/price-book';
import { presetById, type Level } from '../data/presets';
import type { DestinationSlug } from '../config';
import {
  GUEST_MAX,
  GUEST_MIN,
  NIGHTS_MAX,
  NIGHTS_MIN,
  RANGE_FRACTION,
  decodeItems,
  encodeItems,
  enquireSearch,
  estimateWedding,
  formatMoney,
  formatRange,
  seasonTextFor,
  storedEstimate,
  type CalculatorInput,
  type Estimate,
  type LineChoice,
} from '../lib/calculator';

const PINS_KEY = 'vowsinvietnam.calculatorPins.v1';
const PIN_LIMIT = 3;

interface Pin {
  id: string;
  destination: string;
  destinationName: string;
  monthName: string;
  guests: number;
  presetName: string;
  currency: CurrencyCode;
  lowUsd: number;
  highUsd: number;
  perGuestLowUsd: number;
  perGuestHighUsd: number;
}

function must<T extends HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export interface CalculatorRenderState {
  estimate: Estimate;
  unlocked: boolean;
  currency: CurrencyCode;
  destinationName: string;
}

export interface CalculatorHooks {
  /** Runs after every render, once the core panels are painted. */
  onRender?: (state: CalculatorRenderState) => void;
}

export function mountCalculator(hooks: CalculatorHooks = {}) {
  const guests = must<HTMLInputElement>('guests');
  const nights = must<HTMLInputElement>('nights');
  const destination = must<HTMLSelectElement>('destination');
  const month = must<HTMLSelectElement>('month');
  const tax = must<HTMLInputElement>('include-tax');
  const season = must<HTMLElement>('season-readout');
  const gate = must<HTMLFormElement>('calc-gate');
  const gateError = must<HTMLElement>('gate-error');
  const gateButton = must<HTMLButtonElement>('gate-submit');
  const result = must<HTMLElement>('calc-result-panel');
  const total = must<HTMLElement>('calc-total');
  const perGuest = must<HTMLElement>('calc-per');
  const breakdown = must<HTMLElement>('breakdown');
  const drivers = must<HTMLElement>('drivers');
  const enquire = must<HTMLAnchorElement>('calc-enquire');
  const pins = must<HTMLElement>('pins');
  const pinButton = must<HTMLButtonElement>('pin-estimate');
  const savedNote = must<HTMLElement>('saved-note');
  const updateButton = must<HTMLButtonElement>('save-update');
  const copyStatus = must<HTMLElement>('copy-status');
  const stickyLabel = must<HTMLElement>('sticky-label');
  const stickyLink = must<HTMLAnchorElement>('sticky-link');
  const heading = must<HTMLElement>('result-heading');

  let currency: CurrencyCode = 'AUD';
  let unlocked = false;
  let savedKey = '';
  let applying = false;

  function destinationName() {
    return destination.selectedOptions[0]?.textContent?.trim() || destination.value;
  }

  function readQuoteUsd(id: string) {
    const input = must<HTMLInputElement>(`quote-${id}`);
    const raw = input.dataset.usd;
    if (raw == null || raw === '') return undefined;
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount < 0) return undefined;
    return amount;
  }

  function readLines(): LineChoice[] {
    return PRICE_BOOK.map((line) => {
      const enabled = must<HTMLInputElement>(`on-${line.id}`).checked;
      const selected = document.querySelector<HTMLInputElement>(`input[name="level-${line.id}"]:checked`);
      const level = (selected?.value as Level) || 'mid';
      return { id: line.id, enabled, level, quoteUsd: readQuoteUsd(line.id) };
    });
  }

  function readInput(): CalculatorInput {
    const preset = document.querySelector<HTMLInputElement>('input[name="preset"]:checked')?.value || 'resort';
    return {
      guests: clamp(Math.round(Number(guests.value) || GUEST_MIN), GUEST_MIN, GUEST_MAX),
      destination: destination.value as DestinationSlug,
      month: clamp(Number(month.value) || 3, 1, 12),
      nights: clamp(Math.round(Number(nights.value) || 0), NIGHTS_MIN, NIGHTS_MAX),
      preset,
      currency,
      includeTax: tax.checked,
      lines: readLines(),
    };
  }

  function setCurrencyPressed() {
    document.querySelectorAll<HTMLButtonElement>('[data-currency]').forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset.currency === currency ? 'true' : 'false');
    });
    document.querySelectorAll<HTMLElement>('[data-quote-currency]').forEach((node) => {
      node.textContent = currency;
    });
  }

  function writeQuoteFieldsFromUsd() {
    const rate = EXCHANGE_RATES[currency].rate;
    for (const line of PRICE_BOOK) {
      const input = must<HTMLInputElement>(`quote-${line.id}`);
      if (!input.dataset.usd) continue;
      const local = Number(input.dataset.usd) * rate;
      input.value = Number.isFinite(local) ? String(Math.round(local)) : '';
    }
  }

  function syncQuoteDataset(input: HTMLInputElement) {
    const trimmed = input.value.trim().replace(/,/g, '');
    if (!trimmed) {
      delete input.dataset.usd;
      return;
    }
    const local = Number(trimmed);
    if (!Number.isFinite(local) || local < 0) return;
    const usd = local / EXCHANGE_RATES[currency].rate;
    input.dataset.usd = String(Math.round(usd * 100) / 100);
  }

  function setLineEnabledState() {
    for (const line of PRICE_BOOK) {
      const enabled = must<HTMLInputElement>(`on-${line.id}`).checked;
      document.querySelectorAll<HTMLInputElement>(`input[name="level-${line.id}"]`).forEach((input) => {
        input.disabled = !enabled;
      });
      must<HTMLInputElement>(`quote-${line.id}`).disabled = !enabled;
    }
  }

  function applyPreset(id: string) {
    const preset = presetById(id);
    const radio = document.querySelector<HTMLInputElement>(`input[name="preset"][value="${preset.id}"]`);
    if (radio) radio.checked = true;
    for (const line of PRICE_BOOK) {
      const choice = preset.lines[line.id];
      must<HTMLInputElement>(`on-${line.id}`).checked = choice?.enabled ?? false;
      const level = document.querySelector<HTMLInputElement>(
        `input[name="level-${line.id}"][value="${choice?.level ?? 'mid'}"]`,
      );
      if (level) level.checked = true;
      const quote = must<HTMLInputElement>(`quote-${line.id}`);
      quote.value = '';
      delete quote.dataset.usd;
    }
  }

  function applyChoice(choice: LineChoice) {
    const line = PRICE_BOOK.find((item) => item.id === choice.id);
    if (!line) return;
    must<HTMLInputElement>(`on-${line.id}`).checked = choice.enabled;
    const level = document.querySelector<HTMLInputElement>(`input[name="level-${line.id}"][value="${choice.level}"]`);
    if (level) level.checked = true;
    const quote = must<HTMLInputElement>(`quote-${line.id}`);
    if (choice.quoteUsd == null) {
      quote.value = '';
      delete quote.dataset.usd;
      return;
    }
    quote.dataset.usd = String(choice.quoteUsd);
    quote.value = String(Math.round(choice.quoteUsd * EXCHANGE_RATES[currency].rate));
  }

  function writeUrl(input: CalculatorInput) {
    const params = new URLSearchParams({
      guests: String(input.guests),
      destination: input.destination,
      month: String(input.month),
      preset: input.preset,
      currency: input.currency,
      tax: input.includeTax ? '1' : '0',
      nights: String(input.nights),
      items: encodeItems(input.lines),
    });
    const mode = new URLSearchParams(location.search).get('mode');
    if (mode === 'detailed') params.set('mode', mode);
    const next = `${location.pathname}?${params.toString()}`;
    if (`${location.pathname}${location.search}` !== next) {
      history.replaceState(null, '', next);
    }
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    const guestCount = Number(params.get('guests'));
    if (Number.isFinite(guestCount) && guestCount > 0) {
      guests.value = String(clamp(Math.round(guestCount), GUEST_MIN, GUEST_MAX));
    }
    const dest = params.get('destination');
    if (dest && [...destination.options].some((option) => option.value === dest)) destination.value = dest;
    const monthValue = Number(params.get('month'));
    if (monthValue >= 1 && monthValue <= 12) month.value = String(monthValue);
    if (params.has('nights')) {
      nights.value = String(clamp(Math.round(Number(params.get('nights')) || 0), NIGHTS_MIN, NIGHTS_MAX));
    }
    if (params.get('tax') === '1') tax.checked = true;
    if (params.get('tax') === '0') tax.checked = false;
    const requested = params.get('currency');
    if (requested && isCurrencyCode(requested)) currency = requested;
    else currency = currencyForLocale(navigator.language);
    applyPreset(params.get('preset') || 'resort');
    const items = decodeItems(params.get('items'));
    items?.forEach(applyChoice);
  }

  function loadPins(): Pin[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(PINS_KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item) => item && typeof item.id === 'string').slice(0, PIN_LIMIT);
    } catch {
      return [];
    }
  }

  function savePins(list: Pin[]) {
    localStorage.setItem(PINS_KEY, JSON.stringify(list.slice(0, PIN_LIMIT)));
  }

  function paintPins() {
    const list = loadPins();
    pins.replaceChildren();
    pinButton.disabled = list.length >= PIN_LIMIT;
    pinButton.textContent = list.length >= PIN_LIMIT ? 'Three estimates pinned' : 'Pin this estimate';
    for (const pin of list) {
      const item = document.createElement('li');
      item.className = 'pin-card';
      const text = document.createElement('p');
      const title = document.createElement('strong');
      title.textContent = `${pin.destinationName} · ${pin.monthName} · ${pin.guests} guests · ${pin.presetName}`;
      text.append(title, document.createElement('br'), document.createTextNode(`${formatRange(pin.lowUsd, pin.highUsd, pin.currency)} · about ${formatRange(pin.perGuestLowUsd, pin.perGuestHighUsd, pin.currency)} a guest`));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-outline';
      remove.textContent = `Remove ${pin.destinationName}`;
      remove.addEventListener('click', () => {
        savePins(loadPins().filter((entry) => entry.id !== pin.id));
        paintPins();
      });
      item.append(text, remove);
      pins.append(item);
    }
  }

  function driverItems(estimate: Estimate, name: string) {
    const items: string[] = [];
    if (estimate.largest && estimate.pointUsd > 0) {
      const percent = Math.round(estimate.largest.share * 100);
      items.push(
        `${estimate.largest.label} is the largest line, about ${formatMoney(estimate.largest.pointUsd, currency)} (${percent}% of the midpoint).`,
      );
    }
    items.push(
      `One more guest adds about ${formatMoney(estimate.perExtraGuestUsd, currency)} at these settings.`,
    );
    const seasonAmount = Math.abs(estimate.seasonDeltaUsd);
    const taxAmount = estimate.input.includeTax ? estimate.taxInPointUsd : estimate.taxIfEnabledUsd;
    const placeAmount = Math.abs(estimate.placeDeltaUsd);
    const third: { amount: number; text: string }[] = [];
    if (estimate.seasonDeltaUsd > 0) {
      third.push({
        amount: seasonAmount,
        text: `Peak season adds about ${formatMoney(seasonAmount, currency)} compared with a shoulder month.`,
      });
    } else if (estimate.seasonDeltaUsd < 0) {
      third.push({
        amount: seasonAmount,
        text: `This quieter month is about ${formatMoney(seasonAmount, currency)} lower than a shoulder month.`,
      });
    }
    if (estimate.input.includeTax) {
      third.push({
        amount: taxAmount,
        text: `Tax and service, about 15%, is roughly ${formatMoney(taxAmount, currency)} of this midpoint.`,
      });
    } else {
      third.push({
        amount: taxAmount,
        text: `Adding tax and service (about 15% on hotel lines) would add about ${formatMoney(taxAmount, currency)}.`,
      });
    }
    if (placeAmount >= 100) {
      const direction = estimate.placeDeltaUsd > 0 ? 'higher' : 'lower';
      third.push({
        amount: placeAmount,
        text: `${name} sits ${direction} than a Hoi An baseline, about ${formatMoney(placeAmount, currency)} on this setup.`,
      });
    }
    third.sort((a, b) => b.amount - a.amount);
    if (third[0] && third[0].amount >= 50) items.push(third[0].text);
    else if (estimate.second) {
      items.push(`${estimate.second.label} is next, about ${formatMoney(estimate.second.pointUsd, currency)}.`);
    }
    return items.slice(0, 3);
  }

  function paintResult(estimate: Estimate) {
    const name = destinationName();
    season.textContent = seasonTextFor(name, estimate.input);
    total.textContent = formatRange(estimate.lowUsd, estimate.highUsd, currency);
    perGuest.textContent = `About ${formatRange(estimate.perGuestLowUsd, estimate.perGuestHighUsd, currency)} a guest. The band is about plus or minus ${Math.round(RANGE_FRACTION * 100)}%.`;
    breakdown.replaceChildren();
    for (const line of estimate.lines) {
      const card = document.createElement('li');
      card.className = 'breakdown-card';
      const label = document.createElement('p');
      label.className = 'breakdown-label';
      label.textContent = line.label;
      const badge = document.createElement('p');
      badge.className = 'badge';
      badge.textContent = line.badge;
      const amount = document.createElement('p');
      amount.className = 'breakdown-amount';
      amount.textContent = formatRange(line.lowUsd, line.highUsd, currency);
      card.append(label, badge);
      if (line.quoted) {
        const note = document.createElement('p');
        note.className = 'form-hint';
        note.textContent = 'Using the figure you typed.';
        card.append(note);
      }
      card.append(amount);
      breakdown.append(card);
    }
    drivers.replaceChildren();
    for (const text of driverItems(estimate, name)) {
      const item = document.createElement('li');
      item.textContent = text;
      drivers.append(item);
    }
    enquire.href = enquireSearch(estimate, name);
    const currentKey = JSON.stringify(storedEstimate(estimate));
    const dirty = savedKey !== '' && currentKey !== savedKey;
    savedNote.hidden = !dirty;
    updateButton.hidden = !dirty;
    stickyLabel.textContent = formatRange(estimate.lowUsd, estimate.highUsd, currency);
    stickyLink.textContent = 'Details';
    stickyLink.href = '#calculator-result';
  }

  function paintLocked(estimate: Estimate) {
    season.textContent = seasonTextFor(destinationName(), estimate.input);
    stickyLabel.textContent = 'Add your email to see the total';
    stickyLink.textContent = 'Enter email';
    stickyLink.href = '#calculator-gate';
  }

  function render() {
    guests.value = String(clamp(Math.round(Number(guests.value) || GUEST_MIN), GUEST_MIN, GUEST_MAX));
    nights.value = String(clamp(Math.round(Number(nights.value) || 0), NIGHTS_MIN, NIGHTS_MAX));
    setLineEnabledState();
    setCurrencyPressed();
    const input = readInput();
    const estimate = estimateWedding(input);
    writeUrl(input);
    if (unlocked) paintResult(estimate);
    else paintLocked(estimate);
    hooks.onRender?.({ estimate, unlocked, currency, destinationName: destinationName() });
    return estimate;
  }

  function showGateError(status: number, message?: string) {
    gateError.hidden = false;
    if (status === 429) {
      gateError.textContent = 'Please wait a few minutes, then try again. Your choices are still here.';
      return;
    }
    if (status === 400 && message && message !== 'unavailable') {
      gateError.textContent = message;
      return;
    }
    gateError.textContent =
      'We couldn’t save your email just now, so the estimate stays hidden. Your choices are still here. Please try again shortly, or email hello@vowsinvietnam.com.';
  }

  async function submitLead() {
    gateError.hidden = true;
    const email = must<HTMLInputElement>('calc-email').value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showGateError(400, 'Add an email address to see the estimate.');
      must<HTMLInputElement>('calc-email').focus();
      return;
    }
    const input = readInput();
    gateButton.disabled = true;
    gateButton.textContent = 'Saving…';
    try {
      const response = await fetch('/api/calculator-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: must<HTMLInputElement>('calc-name').value.trim(),
          email,
          marketing_opt_in: must<HTMLInputElement>('calc-marketing').checked,
          company_website: must<HTMLInputElement>('company_website').value,
          destination: input.destination,
          guests: input.guests,
          month: input.month,
          nights: input.nights,
          preset: input.preset,
          currency: input.currency,
          includeTax: input.includeTax,
          lines: input.lines,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || payload.ok !== true) {
        showGateError(response.status, payload.error);
        if (unlocked) {
          savedNote.hidden = false;
          savedNote.textContent = gateError.textContent;
        }
        return;
      }
      const wasHidden = result.hidden;
      unlocked = true;
      savedKey = JSON.stringify(storedEstimate(estimateWedding(input)));
      gate.hidden = true;
      result.hidden = false;
      render();
      paintPins();
      if (wasHidden) heading.focus();
    } catch {
      showGateError(0);
    } finally {
      gateButton.disabled = false;
      gateButton.textContent = 'Show my estimate';
    }
  }

  readUrl();
  render();

  document.getElementById('calculator')?.addEventListener('input', (event) => {
    if (applying) return;
    const target = event.target;
    if (target instanceof HTMLInputElement && target.id.startsWith('quote-')) syncQuoteDataset(target);
    render();
  });

  document.getElementById('calculator')?.addEventListener('change', (event) => {
    if (applying) return;
    const target = event.target;
    if (target instanceof HTMLInputElement && target.name === 'preset') {
      applying = true;
      applyPreset(target.value);
      applying = false;
    }
    render();
  });

  must<HTMLButtonElement>('guests-dec').addEventListener('click', () => {
    guests.value = String(clamp(Number(guests.value) - 1, GUEST_MIN, GUEST_MAX));
    render();
  });
  must<HTMLButtonElement>('guests-inc').addEventListener('click', () => {
    guests.value = String(clamp(Number(guests.value) + 1, GUEST_MIN, GUEST_MAX));
    render();
  });
  must<HTMLButtonElement>('nights-dec').addEventListener('click', () => {
    nights.value = String(clamp(Number(nights.value) - 1, NIGHTS_MIN, NIGHTS_MAX));
    render();
  });
  must<HTMLButtonElement>('nights-inc').addEventListener('click', () => {
    nights.value = String(clamp(Number(nights.value) + 1, NIGHTS_MIN, NIGHTS_MAX));
    render();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-currency]').forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.currency;
      if (!next || !isCurrencyCode(next) || next === currency) return;
      currency = next;
      writeQuoteFieldsFromUsd();
      render();
    });
  });

  gate.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitLead();
  });

  updateButton.addEventListener('click', () => {
    void submitLead();
  });

  pinButton.addEventListener('click', () => {
    if (!unlocked) return;
    const list = loadPins();
    if (list.length >= PIN_LIMIT) return;
    const estimate = estimateWedding(readInput());
    const preset = presetById(estimate.input.preset);
    list.push({
      id: `${Date.now()}`,
      destination: estimate.input.destination,
      destinationName: destinationName(),
      monthName: month.options[month.selectedIndex]?.textContent?.trim() || '',
      guests: estimate.input.guests,
      presetName: preset.name,
      currency,
      lowUsd: estimate.lowUsd,
      highUsd: estimate.highUsd,
      perGuestLowUsd: estimate.perGuestLowUsd,
      perGuestHighUsd: estimate.perGuestHighUsd,
    });
    savePins(list);
    paintPins();
  });

  must<HTMLButtonElement>('copy-link').addEventListener('click', async () => {
    render();
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      copyStatus.textContent = 'Link copied.';
    } catch {
      copyStatus.textContent = url;
    }
  });

  const print = () => window.print();
  must<HTMLButtonElement>('print-estimate').addEventListener('click', print);
  must<HTMLButtonElement>('pdf-estimate').addEventListener('click', print);
}
