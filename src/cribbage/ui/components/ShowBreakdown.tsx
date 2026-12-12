// How a hand or crib counts, the way players count out loud ("fifteen two, fifteen four, a pair is six"):
// everything that scores, in the usual order, with what it adds and the total so far.
import { type Card, RANK_LABELS, SUIT_SYMBOL, cardName, isRedSuit } from '../../core/cards.ts';
import type { ScoreItem, ShowScore } from '../../core/scoring.ts';

function itemName(item: ScoreItem): string {
  switch (item.kind) {
    case 'fifteen':
      return 'Fifteen';
    case 'pair':
      return 'Pair';
    case 'run':
      return `Run of ${item.cards.length}`;
    case 'flush':
      return 'Flush';
    case 'nobs':
      return 'His nobs';
  }
}

/** Why it scores, where the cards alone don't make it obvious. */
function itemReason(item: ScoreItem): string | null {
  switch (item.kind) {
    case 'fifteen':
      return `${item.cards.map((c) => c.value).join(' + ')} = 15`;
    case 'flush':
      return `${item.cards.length} cards, all ${SUIT_SYMBOL[item.cards[0].suit]}`;
    case 'nobs':
      return 'the Jack of the starter’s suit';
    default:
      return null;
  }
}

/** Small cream cards ("5♥"), readable on the green table and on a plain panel alike. */
export function MiniCards({ cards }: { readonly cards: readonly Card[] }) {
  return (
    <span class="mini-cards">
      {cards.map((c) => (
        <span key={c.id} class={`mini-card${isRedSuit(c.suit) ? ' red' : ''}`} role="img" aria-label={cardName(c)}>
          {RANK_LABELS[c.rank]}{SUIT_SYMBOL[c.suit]}
        </span>
      ))}
    </span>
  );
}

export function ShowBreakdown({ score }: { readonly score: ShowScore }) {
  if (score.total === 0) {
    return (
      <p class="muted small" style={{ margin: 0 }}>
        Nothing scores. Players jokingly call this a “nineteen” hand, because no hand can score exactly 19.
      </p>
    );
  }
  let total = 0;
  return (
    <table class="count-list">
      <caption class="sr-only">How it counts</caption>
      <tbody>
        {score.items.map((item, i) => {
          total += item.points;
          const reason = itemReason(item);
          return (
            <tr key={i}>
              <th scope="row">{itemName(item)} <span class="cl-plus">+{item.points}</span></th>
              <td>
                <MiniCards cards={item.cards} />
                {reason ? <span class="cl-reason">{reason}</span> : null}
              </td>
              <td class="cl-total">{total}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
