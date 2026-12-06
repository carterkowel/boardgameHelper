import { type Card, RANK_LABELS, SUIT_SYMBOL, cardName, isRedSuit } from '../../core/cards.ts';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg';

interface PlayingCardProps {
  readonly card?: Card | null;
  /** Show the back of the card. */
  readonly faceDown?: boolean;
  readonly size?: CardSize;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly dim?: boolean;
  readonly highlight?: boolean;
  readonly class?: string;
  readonly onClick?: () => void;
  readonly label?: string;
}

/** A playing card. Renders as a button when it can be tapped. */
export function PlayingCard({ card, faceDown, size = 'md', selected, disabled, dim, highlight, class: extra, onClick, label }: PlayingCardProps) {
  const classes = ['pcard', size === 'md' ? '' : size];
  if (faceDown || !card) classes.push('back');
  else if (isRedSuit(card.suit)) classes.push('red');
  if (selected) classes.push('selected');
  if (disabled) classes.push('disabled');
  if (dim) classes.push('dim');
  if (highlight) classes.push('highlight');
  if (extra) classes.push(extra);
  const className = classes.filter(Boolean).join(' ');
  const name = label ?? (faceDown || !card ? 'Face-down card' : cardName(card));

  const face = faceDown || !card ? null : (
    <>
      <span class="pc-corner" aria-hidden="true">
        {RANK_LABELS[card.rank]}
        <small>{SUIT_SYMBOL[card.suit]}</small>
      </span>
      <span class="pc-pip" aria-hidden="true">{SUIT_SYMBOL[card.suit]}</span>
    </>
  );

  if (onClick) {
    return (
      <button type="button" class={className} onClick={disabled ? undefined : onClick} disabled={disabled}
        aria-pressed={selected === undefined ? undefined : selected} aria-label={name}>
        {face}
      </button>
    );
  }
  return <span class={className} role="img" aria-label={name}>{face}</span>;
}

/** Inline card text like "10♥", coloured by suit. */
export function CardText({ card }: { readonly card: Card }) {
  return (
    <span class={`card-text${isRedSuit(card.suit) ? ' red' : ''}`}>
      {RANK_LABELS[card.rank]}{SUIT_SYMBOL[card.suit]}
    </span>
  );
}

/** A list of cards as inline text, e.g. "5♥ 5♠ J♦". */
export function CardsText({ cards }: { readonly cards: readonly Card[] }) {
  return (
    <span class="nowrap">
      {cards.map((c, i) => (
        <span key={c.id}>{i > 0 ? ' ' : ''}<CardText card={c} /></span>
      ))}
    </span>
  );
}

export function CardRow({ cards, size = 'sm', tight }: { readonly cards: readonly Card[]; readonly size?: CardSize; readonly tight?: boolean }) {
  return (
    <div class={`card-row${tight ? ' tight' : ''}`}>
      {cards.map((c) => <PlayingCard key={c.id} card={c} size={size} />)}
    </div>
  );
}
