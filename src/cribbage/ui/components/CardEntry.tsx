// Entering cards by hand: a row of slots plus a rank/suit picker.
import { type ComponentChildren, Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { loadJson, saveJson } from '../../../app/storage.ts';
import { type Card, DECK, RANK_LABELS, SUITS, SUIT_NAME, SUIT_SYMBOL, type Suit, cardName, cardOf, isRedSuit, rankName } from '../../core/cards.ts';
import { PlayingCard } from './PlayingCard.tsx';

export interface CardEntry {
  readonly slots: readonly (Card | null)[];
  readonly active: number;
  readonly cards: readonly Card[];
  readonly complete: boolean;
  setActive(index: number): void;
  place(card: Card): void;
  removeActive(): void;
  clear(): void;
  setAll(cards: readonly (Card | null)[]): void;
}

/** Slot state for entering `count` cards. With a storage key, the cards are remembered on this device. */
export function useCardEntry(count: number, storageKey?: string): CardEntry {
  const [slots, setSlots] = useState<(Card | null)[]>(() => {
    const saved = storageKey ? loadJson<(number | null)[]>(storageKey, []) : [];
    return Array.from({ length: count }, (_, i) => {
      const id = saved[i];
      return typeof id === 'number' && id >= 0 && id < 52 ? DECK[id] : null;
    });
  });
  const [active, setActive] = useState(() => Math.max(0, slots.findIndex((c) => c === null)));

  useEffect(() => {
    if (storageKey) saveJson(storageKey, slots.map((c) => (c ? c.id : null)));
  }, [slots, storageKey]);

  const nextEmpty = (from: number, s: readonly (Card | null)[]): number => {
    for (let k = 1; k <= s.length; k++) {
      const i = (from + k) % s.length;
      if (s[i] === null) return i;
    }
    return from;
  };

  return {
    slots,
    active,
    cards: slots.filter((c): c is Card => c !== null),
    complete: slots.every((c) => c !== null),
    setActive,
    place(card) {
      const next = slots.map((c, i) => (i === active ? card : c === card ? null : c));
      setSlots(next);
      setActive(nextEmpty(active, next));
    },
    removeActive() {
      setSlots(slots.map((c, i) => (i === active ? null : c)));
    },
    clear() {
      setSlots(slots.map(() => null));
      setActive(0);
    },
    setAll(cards) {
      const next = Array.from({ length: count }, (_, i) => cards[i] ?? null);
      setSlots(next);
      const empty = next.findIndex((c) => c === null);
      setActive(empty === -1 ? 0 : empty);
    },
  };
}

interface CardPickerProps {
  /** Cards that can't be chosen. */
  readonly used: ReadonlySet<Card>;
  readonly onPick: (card: Card) => void;
  /** Pick by rank alone (any unused suit), for pegging where suits don't matter. */
  readonly rankOnly?: boolean;
  readonly disabled?: boolean;
}

/** Choose a rank and a suit (in either order). */
export function CardPicker({ used, onPick, rankOnly, disabled }: CardPickerProps) {
  const [rank, setRank] = useState<number | null>(null);
  const [suit, setSuit] = useState<Suit | null>(null);
  const free = (r: number, s: Suit) => !used.has(cardOf(r, s));

  const chooseRank = (r: number) => {
    if (rankOnly) {
      const s = SUITS.find((x) => free(r, x));
      if (s) onPick(cardOf(r, s));
      return;
    }
    if (suit && free(r, suit)) {
      onPick(cardOf(r, suit));
      setRank(null);
      setSuit(null);
    } else {
      setRank(rank === r ? null : r);
      setSuit(null);
    }
  };
  const chooseSuit = (s: Suit) => {
    if (rank !== null && free(rank, s)) {
      onPick(cardOf(rank, s));
      setRank(null);
      setSuit(null);
    } else {
      setSuit(suit === s ? null : s);
    }
  };

  return (
    <div class="picker">
      <div class="ranks" role="group" aria-label="Rank">
        {RANK_LABELS.slice(1).map((label, i) => {
          const r = i + 1;
          const anyFree = SUITS.some((s) => free(r, s));
          const fitsSuit = suit === null || free(r, suit);
          return (
            <button key={r} type="button" class="pick-btn" aria-pressed={rank === r} aria-label={rankName(r)}
              disabled={disabled || !anyFree || !fitsSuit} onClick={() => chooseRank(r)}>
              {label}
            </button>
          );
        })}
      </div>
      {rankOnly ? null : (
        <div class="suits" role="group" aria-label="Suit">
          {SUITS.map((s) => (
            <button key={s} type="button" class={`pick-btn suit${isRedSuit(s) ? ' red' : ''}`} aria-pressed={suit === s}
              aria-label={SUIT_NAME[s]} disabled={disabled || (rank !== null && !free(rank, s))} onClick={() => chooseSuit(s)}>
              {SUIT_SYMBOL[s]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface CardSlotsProps {
  readonly entry: CardEntry;
  readonly labels: readonly string[];
  /** Draw a divider before these slot indexes (e.g. before the starter). */
  readonly dividers?: readonly number[];
  /** Start a new row at these slot indexes. */
  readonly breaks?: readonly number[];
  /** Slots styled as the starter. */
  readonly starterSlots?: readonly number[];
}

export function CardSlots({ entry, labels, dividers = [], breaks = [], starterSlots = [] }: CardSlotsProps) {
  return (
    <div class="slots">
      {entry.slots.map((card, i) => (
        <Fragment key={i}>
          {breaks.includes(i) ? <span class="slot-break" aria-hidden="true" /> : null}
          {dividers.includes(i) ? <span class="slot-sep" aria-hidden="true" /> : null}
          <button type="button" class={`slot${i === entry.active ? ' active' : ''}${starterSlots.includes(i) ? ' starter' : ''}`}
            onClick={() => entry.setActive(i)} aria-label={`${labels[i] ?? `Card ${i + 1}`}: ${card ? cardName(card) : 'empty'}`}>
            {card ? <PlayingCard card={card} /> : <span class="slot-empty">+</span>}
            <span class="slot-label">{labels[i] ?? ''}</span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}

interface CardEntryPanelProps extends CardSlotsProps {
  /** Other cards that can't be entered (already used elsewhere). */
  readonly blocked?: readonly Card[];
  /** Extra buttons next to "Clear all", e.g. scanning. */
  readonly actions?: ComponentChildren;
}

/** Slots, picker and the remove / clear buttons together. */
export function CardEntryPanel({ entry, labels, dividers, breaks, starterSlots, blocked = [], actions }: CardEntryPanelProps) {
  const used = new Set<Card>(blocked);
  entry.slots.forEach((c, i) => {
    if (c && i !== entry.active) used.add(c);
  });
  return (
    <div class="stack">
      <CardSlots entry={entry} labels={labels} dividers={dividers} breaks={breaks} starterSlots={starterSlots} />
      <CardPicker used={used} onPick={entry.place} />
      <div class="row between">
        <div class="row">
          <button type="button" class="btn small" onClick={entry.removeActive} disabled={!entry.slots[entry.active]}>Remove card</button>
          <button type="button" class="btn small" onClick={entry.clear} disabled={entry.cards.length === 0}>Clear all</button>
        </div>
        {actions}
      </div>
    </div>
  );
}
