// Cribbage hand/crib counter: pick 4 cards + the starter, see the count with every combination listed.
import {
  type Card, type Suit, JACK, RANKS, RANK_LABELS, SUITS, SUIT_NAME, SUIT_SYMBOL,
  cardLabel, cardName, isRedSuit, sameCard,
} from './cards';
import { type ScoreItem, type ScoreKind, scoreShow } from './scoring';

const SLOT_COUNT = 5;
const STARTER_SLOT = 4;

const KIND_ORDER: readonly ScoreKind[] = ['fifteen', 'pair', 'run', 'flush', 'nobs'];
const KIND_LABEL: Record<ScoreKind, string> = {
  fifteen: 'Fifteens', pair: 'Pairs', run: 'Runs', flush: 'Flush', nobs: 'Nobs',
};

interface CounterState {
  slots: (Card | null)[];
  active: number;
  rank: number | null;
  suit: Suit | null;
  isCrib: boolean;
}

export function mountCribbageCounter(root: HTMLElement): void {
  const state: CounterState = {
    slots: new Array<Card | null>(SLOT_COUNT).fill(null),
    active: 0,
    rank: null,
    suit: null,
    isCrib: false,
  };

  root.innerHTML = `
    <section class="panel">
      <div class="panel__head">
        <h2 class="panel__title">Cards</h2>
        <div class="segmented" role="group" aria-label="What are you counting?">
          <button type="button" data-action="mode" data-mode="hand">Hand</button>
          <button type="button" data-action="mode" data-mode="crib">Crib</button>
        </div>
      </div>
      <div class="slots">
        <div class="slots__group">
          <span class="slots__label" data-role="hand-label"></span>
          <div class="slots__row" data-role="hand-slots"></div>
        </div>
        <div class="slots__group">
          <span class="slots__label">Starter</span>
          <div class="slots__row" data-role="starter-slot"></div>
        </div>
      </div>
    </section>

    <section class="panel picker" aria-label="Pick a card">
      <p class="picker__prompt" data-role="prompt"></p>
      <div class="picker__ranks">
        ${RANKS.map((r) => `<button type="button" class="pick" data-action="rank" data-rank="${r}">${RANK_LABELS[r]}</button>`).join('')}
      </div>
      <div class="picker__suits">
        ${SUITS.map((s) => `<button type="button" class="pick pick--suit${isRedSuit(s) ? ' is-red' : ''}" data-action="suit" data-suit="${s}" aria-label="${SUIT_NAME[s]}">${SUIT_SYMBOL[s]}</button>`).join('')}
      </div>
      <div class="picker__actions">
        <button type="button" class="text-btn" data-action="remove">Remove this card</button>
        <button type="button" class="text-btn" data-action="clear">Clear all</button>
      </div>
    </section>

    <section class="panel result" aria-live="polite" data-role="result"></section>
  `;

  const handLabel = query(root, '[data-role="hand-label"]');
  const handSlots = query(root, '[data-role="hand-slots"]');
  const starterSlot = query(root, '[data-role="starter-slot"]');
  const prompt = query(root, '[data-role="prompt"]');
  const result = query(root, '[data-role="result"]');
  const modeButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-action="mode"]')];
  const rankButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-action="rank"]')];
  const suitButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-action="suit"]')];

  root.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!button || button.disabled) return;
    const data = button.dataset;

    switch (data.action) {
      case 'mode':
        state.isCrib = data.mode === 'crib';
        break;
      case 'slot':
        state.active = Number(data.slot);
        state.rank = null;
        state.suit = null;
        break;
      case 'rank':
        state.rank = Number(data.rank);
        placePendingCard(state);
        break;
      case 'suit':
        state.suit = data.suit as Suit;
        placePendingCard(state);
        break;
      case 'remove':
        state.slots[state.active] = null;
        state.rank = null;
        state.suit = null;
        break;
      case 'clear':
        state.slots.fill(null);
        state.active = 0;
        state.rank = null;
        state.suit = null;
        break;
    }
    render();
  });

  render();

  function render(): void {
    for (const b of modeButtons) b.setAttribute('aria-pressed', String((b.dataset.mode === 'crib') === state.isCrib));
    handLabel.textContent = state.isCrib ? 'Crib' : 'Your hand';
    handSlots.innerHTML = [0, 1, 2, 3].map(slotHtml).join('');
    starterSlot.innerHTML = slotHtml(STARTER_SLOT);

    // Cards already placed in other slots can't be picked again.
    const used = state.slots.filter((c, i): c is Card => c !== null && i !== state.active);
    const isUsed = (rank: number, suit: Suit) => used.some((c) => sameCard(c, { rank, suit }));
    for (const b of rankButtons) {
      const rank = Number(b.dataset.rank);
      b.setAttribute('aria-pressed', String(state.rank === rank));
      b.disabled = state.suit !== null ? isUsed(rank, state.suit) : SUITS.every((s) => isUsed(rank, s));
    }
    for (const b of suitButtons) {
      const suit = b.dataset.suit as Suit;
      b.setAttribute('aria-pressed', String(state.suit === suit));
      b.disabled = state.rank !== null && isUsed(state.rank, suit);
    }

    prompt.innerHTML = promptHtml();
    result.innerHTML = resultHtml();
  }

  function slotName(i: number): string {
    if (i === STARTER_SLOT) return 'Starter';
    return `${state.isCrib ? 'Crib' : 'Hand'} card ${i + 1}`;
  }

  function slotHtml(i: number): string {
    const card = state.slots[i];
    const active = i === state.active;
    return `<button type="button" class="slot${active ? ' is-active' : ''}" data-action="slot" data-slot="${i}"
      aria-pressed="${active}" aria-label="${slotName(i)}: ${card ? cardName(card) : 'empty'}">${cardFace(card)}</button>`;
  }

  function promptHtml(): string {
    const target = `<strong>${slotName(state.active)}</strong>`;
    if (state.rank !== null) return `${target}: now pick a suit for the ${RANK_LABELS[state.rank]}`;
    if (state.suit !== null) return `${target}: now pick a rank (${SUIT_SYMBOL[state.suit]})`;
    return `${target}: pick a rank and a suit`;
  }

  function resultHtml(): string {
    const missing = state.slots.filter((c) => c === null).length;
    if (missing > 0) {
      return `<p class="result__empty">Pick ${missing} more card${missing === 1 ? '' : 's'} to see the count.</p>`;
    }

    const hand = state.slots.slice(0, 4) as Card[];
    const starter = state.slots[STARTER_SLOT] as Card;
    const score = scoreShow(hand, starter, { isCrib: state.isCrib });

    const groups = KIND_ORDER.map((kind) => {
      const items = score.items.filter((item) => item.kind === kind);
      const points = score.subtotals[kind];
      return `
        <div class="breakdown__group${points === 0 ? ' is-zero' : ''}">
          <div class="breakdown__head"><span>${KIND_LABEL[kind]}</span><span class="pts">${points}</span></div>
          ${items.length > 0 ? `<ul class="breakdown__items">${items.map(itemHtml).join('')}</ul>` : ''}
        </div>`;
    }).join('');

    const notes: string[] = [];
    if (starter.rank === JACK) {
      notes.push('The starter is a Jack, so the dealer pegged 2 for “his heels” when it was cut. That isn’t part of this count.');
    }
    if (state.isCrib && hand.every((c) => c.suit === hand[0].suit) && starter.suit !== hand[0].suit) {
      notes.push('All 4 crib cards are one suit, but a crib flush only counts when the starter matches too.');
    }

    return `
      <div class="total">
        <span class="total__label">${state.isCrib ? 'Crib' : 'Hand'} scores</span>
        <span class="total__value">${score.total}</span>
      </div>
      <div class="breakdown">${groups}</div>
      ${notes.map((n) => `<p class="note">${n}</p>`).join('')}`;
  }
}

/** Once both a rank and a suit are chosen, put that card in the active slot and move to the next empty one. */
function placePendingCard(state: CounterState): void {
  if (state.rank === null || state.suit === null) return;
  const card: Card = { rank: state.rank, suit: state.suit };
  if (state.slots.some((c, i) => i !== state.active && c !== null && sameCard(c, card))) {
    state.suit = null; // already used elsewhere; let them pick again
    return;
  }
  state.slots[state.active] = card;
  state.rank = null;
  state.suit = null;
  for (let step = 1; step <= SLOT_COUNT; step++) {
    const next = (state.active + step) % SLOT_COUNT;
    if (state.slots[next] === null) {
      state.active = next;
      return;
    }
  }
}

function itemHtml(item: ScoreItem): string {
  const separator = item.kind === 'fifteen' ? '<span class="op">+</span>' : '';
  const detail: Partial<Record<ScoreKind, string>> = {
    run: `run of ${item.cards.length}`,
    flush: `${item.cards.length}-card flush`,
    nobs: 'matches starter suit',
  };
  return `
    <li>
      <span class="chips">${item.cards.map(chip).join(separator)}</span>
      ${detail[item.kind] ? `<span class="detail">${detail[item.kind]}</span>` : ''}
      <span class="pts">+${item.points}</span>
    </li>`;
}

function cardFace(card: Card | null): string {
  if (!card) return '<span class="card card--empty" aria-hidden="true">+</span>';
  return `<span class="card${isRedSuit(card.suit) ? ' is-red' : ''}" aria-hidden="true">
    <span class="card__rank">${RANK_LABELS[card.rank]}</span><span class="card__suit">${SUIT_SYMBOL[card.suit]}</span>
  </span>`;
}

function chip(card: Card): string {
  return `<span class="chip${isRedSuit(card.suit) ? ' is-red' : ''}">${cardLabel(card)}</span>`;
}

function query(root: HTMLElement, selector: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  return el;
}
