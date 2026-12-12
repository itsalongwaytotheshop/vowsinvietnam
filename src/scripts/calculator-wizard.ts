import { EXCHANGE_RATES } from '../data/exchange-rates';
import { presetById } from '../data/presets';
import { monthName, seasonFor, type Season } from '../data/seasons';
import type { DestinationSlug } from '../config';
import { GUEST_MAX, GUEST_MIN, formatMoney, formatRange } from '../lib/calculator';
import { mountCalculator, type CalculatorRenderState } from './calculator-ui';

/** Easy Weddings national survey, 2026: average Australian wedding spend, in AUD. */
const AUS_AVERAGE_AUD = 38252;
const STEPS = 4;

type Mode = 'quick' | 'detailed';

const SEASON_LABEL: Record<Season, string> = {
  peak: 'Peak season',
  shoulder: 'Shoulder season',
  quiet: 'Quiet season',
};

const SEASON_NOTE: Record<Season, string> = {
  peak: 'Best weather. Books first.',
  shoulder: 'Good weather, baseline prices.',
  quiet: 'Wetter or hotter. Lower prices, plan a covered backup.',
};

function $(id: string) {
  return document.getElementById(id);
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function mountWizard() {
  const shell = $('calculator');
  const main = $('calc-main');
  if (!shell || !main) return;

  const guests = $('guests') as HTMLInputElement;
  const range = $('guests-range') as HTMLInputElement;
  const readout = $('guests-readout');
  const destination = $('destination') as HTMLSelectElement;
  const month = $('month') as HTMLSelectElement;
  const moreDest = $('more-destinations');
  const moreDestToggle = $('more-destinations-toggle') as HTMLButtonElement | null;

  const params = new URLSearchParams(location.search);
  let mode: Mode = params.get('mode') === 'detailed' ? 'detailed' : 'quick';
  let step = 1;
  const done = new Set<number>();
  let last: CalculatorRenderState | null = null;

  // A shared link that already carries a full setup opens on the estimate.
  if (params.has('preset') || params.has('items')) {
    done.add(1).add(2).add(3);
    step = 4;
  } else if (params.has('destination')) {
    done.add(2);
  }

  function setMode(next: Mode, scroll = false) {
    mode = next;
    shell!.dataset.mode = mode;
    document.querySelectorAll<HTMLButtonElement>('[data-mode-switch]').forEach((button) => {
      const active = button.dataset.modeSwitch === mode;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const url = new URL(location.href);
    if (mode === 'detailed') url.searchParams.set('mode', 'detailed');
    else url.searchParams.delete('mode');
    history.replaceState(null, '', url.pathname + url.search);
    paintSteps();
    if (scroll && mode === 'detailed') {
      $('calc-lines')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    } else if (scroll) {
      main!.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function goTo(next: number, focus = true) {
    const target = Math.min(STEPS, Math.max(1, next));
    if (target > step) for (let i = step; i < target; i += 1) done.add(i);
    step = target;
    paintSteps();
    if (mode === 'detailed') {
      document.querySelector<HTMLElement>('[data-step-panel="' + step + '"]')?.scrollIntoView({
        behavior: reducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
      return;
    }
    const top = main!.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) {
      main!.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
    if (focus) {
      document.querySelector<HTMLElement>('[data-step-panel="' + step + '"] .step-title')?.focus({ preventScroll: true });
    }
  }

  function completedCount() {
    let count = 0;
    for (let i = 1; i <= 3; i += 1) if (done.has(i)) count += 1;
    if (last?.unlocked) count += 1;
    return count;
  }

  function paintSteps() {
    shell!.dataset.step = String(step);
    document.querySelectorAll<HTMLElement>('[data-step-panel]').forEach((panel) => {
      const id = panel.dataset.stepPanel;
      panel.classList.toggle('is-active', id === String(step));
    });
    document.querySelectorAll<HTMLButtonElement>('[data-goto-step]').forEach((button) => {
      const n = Number(button.dataset.gotoStep);
      const item = button.closest('li');
      const complete = n === 4 ? Boolean(last?.unlocked) : done.has(n);
      item?.classList.toggle('is-current', n === step);
      item?.classList.toggle('is-done', complete);
      if (n === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    const fill = $('stepper-fill');
    if (fill) fill.style.setProperty('--progress', String((step - 1) / (STEPS - 1)));
    const count = $('step-count');
    if (count) count.textContent = 'Step ' + step + ' of ' + STEPS;
    const percent = Math.round((completedCount() / STEPS) * 100);
    const snapBar = $('snap-progress-fill');
    if (snapBar) snapBar.style.width = percent + '%';
    const snapPercent = $('snap-progress-label');
    if (snapPercent) snapPercent.textContent = percent === 100 ? 'Complete' : percent + '% complete';
    const mobileBar = $('sticky-progress-fill');
    if (mobileBar) mobileBar.style.width = Math.max(percent, ((step - 1) / STEPS) * 100) + '%';
    document.querySelectorAll<HTMLElement>('[data-snap]').forEach((row) => {
      const n = Number(row.dataset.snap);
      row.classList.toggle('is-set', done.has(n) || (n < step));
      row.classList.toggle('is-editing', n === step && mode === 'quick');
    });
    if (last) paintSticky(last);
  }

  function paintSticky(state: CalculatorRenderState) {
    const label = $('sticky-label');
    const link = $('sticky-link') as HTMLAnchorElement | null;
    const meta = $('sticky-meta');
    if (!label || !link) return;
    const input = state.estimate.input;
    if (meta) meta.textContent = input.guests + ' guests · ' + state.destinationName + ' · ' + monthName(input.month).slice(0, 3);
    if (state.unlocked) {
      label.textContent = formatRange(state.estimate.lowUsd, state.estimate.highUsd, state.currency);
      link.textContent = 'Details';
      link.href = '#calc-result-panel';
      link.dataset.action = 'details';
      return;
    }
    if (mode === 'quick' && step < STEPS) {
      label.textContent = 'Step ' + step + ' of ' + STEPS;
      link.textContent = step === 3 ? 'See estimate' : 'Next';
      link.href = '#calculator';
      link.dataset.action = 'next';
      return;
    }
    label.textContent = 'Your estimate is ready';
    link.textContent = 'Unlock';
    link.href = '#calc-gate';
    link.dataset.action = 'unlock';
  }

  function paintSeasonDots(slug: DestinationSlug, selectedMonth: number) {
    document.querySelectorAll<HTMLInputElement>('input[name="month-choice"]').forEach((radio) => {
      const m = Number(radio.value);
      const season = seasonFor(slug, m);
      const label = radio.closest('label');
      if (label) label.dataset.season = season;
      const tip = label?.querySelector('.month-season');
      if (tip) tip.textContent = SEASON_LABEL[season].replace(' season', '');
      radio.checked = m === selectedMonth;
    });
    const season = seasonFor(slug, selectedMonth);
    document.querySelectorAll<HTMLElement>('[data-season-badge]').forEach((badge) => {
      badge.dataset.season = season;
      badge.textContent = SEASON_LABEL[season];
    });
    const note = $('season-note');
    if (note) note.textContent = SEASON_NOTE[season];
  }

  function paintShareBar(state: CalculatorRenderState) {
    const bar = $('share-bar');
    const legend = $('share-legend');
    if (!bar || !legend) return;
    bar.replaceChildren();
    legend.replaceChildren();
    const total = state.estimate.pointUsd;
    if (total <= 0) return;
    const lines = [...state.estimate.lines].filter((l) => l.pointUsd > 0).sort((a, b) => b.pointUsd - a.pointUsd);
    const top = lines.slice(0, 5);
    const rest = lines.slice(5).reduce((sum, l) => sum + l.pointUsd, 0);
    const parts = top.map((l) => ({ label: l.label, amount: l.pointUsd }));
    if (rest > 0) parts.push({ label: 'Everything else', amount: rest });
    parts.forEach((part, index) => {
      const share = part.amount / total;
      const seg = document.createElement('span');
      seg.className = 'share-seg share-' + index;
      seg.style.flexGrow = String(share);
      seg.title = part.label + ': ' + Math.round(share * 100) + '%';
      bar.append(seg);
      const item = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'share-dot share-' + index;
      dot.setAttribute('aria-hidden', 'true');
      item.append(dot, document.createTextNode(part.label + ' · ' + Math.round(share * 100) + '% · ' + formatMoney(part.amount, state.currency)));
      legend.append(item);
    });
  }

  function paintCompare(state: CalculatorRenderState) {
    const wrap = $('aus-compare');
    if (!wrap) return;
    const ausUsd = AUS_AVERAGE_AUD / EXCHANGE_RATES.AUD.rate;
    const mid = state.estimate.pointUsd;
    const max = Math.max(ausUsd, mid, 1);
    const ausBar = $('aus-bar');
    const vnBar = $('vn-bar');
    const ausValue = $('aus-value');
    const vnValue = $('vn-value');
    if (ausBar) ausBar.style.width = (ausUsd / max) * 100 + '%';
    if (vnBar) vnBar.style.width = (mid / max) * 100 + '%';
    if (ausValue) ausValue.textContent = formatMoney(ausUsd, state.currency);
    if (vnValue) vnValue.textContent = formatMoney(mid, state.currency);
  }

  function onRender(state: CalculatorRenderState) {
    last = state;
    const input = state.estimate.input;
    if (range) {
      range.value = String(input.guests);
      const fill = (input.guests - GUEST_MIN) / (GUEST_MAX - GUEST_MIN);
      range.style.setProperty('--fill', String(fill));
      range.setAttribute('aria-valuetext', input.guests + ' guests');
    }
    if (readout) readout.textContent = String(input.guests);
    document.querySelectorAll<HTMLButtonElement>('[data-guests]').forEach((chip) => {
      chip.setAttribute('aria-pressed', Number(chip.dataset.guests) === input.guests ? 'true' : 'false');
    });
    document.querySelectorAll<HTMLInputElement>('input[name="dest-choice"]').forEach((radio) => {
      radio.checked = radio.value === input.destination;
    });
    // Keep a chosen destination visible even when it sits in the "show all" list.
    const chosenHidden = moreDest?.querySelector<HTMLInputElement>('input[name="dest-choice"]:checked');
    if (chosenHidden && moreDest?.hidden) {
      moreDest.hidden = false;
      moreDestToggle?.setAttribute('aria-expanded', 'true');
      if (moreDestToggle) moreDestToggle.textContent = 'Show fewer destinations';
    }
    paintSeasonDots(input.destination, input.month);

    const preset = presetById(input.preset);
    const set = (id: string, text: string) => {
      const node = $(id);
      if (node) node.textContent = text;
    };
    set('snap-guests', input.guests + ' guests');
    set('snap-destination', state.destinationName);
    set('snap-style', preset.name);
    set('snap-month', monthName(input.month));
    set('recap-guests', input.guests + ' guests');
    set('recap-destination', state.destinationName);
    set('recap-style', preset.name);
    set('recap-month', monthName(input.month));

    const locked = $('snap-locked');
    const open = $('snap-open');
    if (locked) locked.hidden = state.unlocked;
    if (open) open.hidden = !state.unlocked;
    if (state.unlocked) {
      set('snap-total', formatRange(state.estimate.lowUsd, state.estimate.highUsd, state.currency));
      set('snap-per', 'About ' + formatRange(state.estimate.perGuestLowUsd, state.estimate.perGuestHighUsd, state.currency) + ' a guest');
      const snapEnquire = $('snap-enquire') as HTMLAnchorElement | null;
      const enquire = $('calc-enquire') as HTMLAnchorElement | null;
      if (snapEnquire && enquire) snapEnquire.href = enquire.href;
      paintShareBar(state);
      paintCompare(state);
    }
    paintSteps();
  }

  // Capture runs before the calculator's own listeners, so the hidden selects
  // hold the new value by the time it recalculates.
  shell.addEventListener(
    'input',
    (event) => {
      const target = event.target;
      if (target === range) guests.value = range.value;
    },
    true,
  );
  shell.addEventListener(
    'change',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target === range) guests.value = range.value;
      if (target.name === 'dest-choice') destination.value = target.value;
      if (target.name === 'month-choice') month.value = target.value;
    },
    true,
  );

  document.querySelectorAll<HTMLButtonElement>('[data-guests]').forEach((chip) => {
    chip.addEventListener('click', () => {
      guests.value = chip.dataset.guests || '40';
      guests.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  moreDestToggle?.addEventListener('click', () => {
    if (!moreDest) return;
    moreDest.hidden = !moreDest.hidden;
    moreDestToggle.setAttribute('aria-expanded', moreDest.hidden ? 'false' : 'true');
    moreDestToggle.textContent = moreDest.hidden ? 'Show all 16 destinations' : 'Show fewer destinations';
  });

  document.querySelectorAll<HTMLButtonElement>('[data-next]').forEach((button) => {
    button.addEventListener('click', () => goTo(step + 1));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((button) => {
    button.addEventListener('click', () => goTo(step - 1));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-goto-step]').forEach((button) => {
    button.addEventListener('click', () => goTo(Number(button.dataset.gotoStep)));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-mode-switch]').forEach((button) => {
    button.addEventListener('click', () => setMode(button.dataset.modeSwitch === 'detailed' ? 'detailed' : 'quick', true));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-open-detailed]').forEach((button) => {
    button.addEventListener('click', () => setMode('detailed', true));
  });

  $('sticky-link')?.addEventListener('click', (event) => {
    const link = event.currentTarget as HTMLAnchorElement;
    const action = link.dataset.action;
    if (action === 'next') {
      event.preventDefault();
      goTo(step + 1);
      return;
    }
    if (action === 'unlock') {
      event.preventDefault();
      if (step !== 4) goTo(4, false);
      const email = $('calc-email') as HTMLInputElement | null;
      email?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
      email?.focus({ preventScroll: true });
      return;
    }
    if (action === 'details') {
      event.preventDefault();
      if (step !== 4) goTo(4, false);
      $('calc-result-panel')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  });

  shell.dataset.mode = mode;
  setMode(mode);
  mountCalculator({ onRender });
  shell.classList.add('is-ready');
}
