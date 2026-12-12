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

const COUNT_WORDS = ['', 'a', 'two', 'three', 'four', 'five', 'six'];

/**
 * The count in one sentence, the way it's said out loud: "Fifteen 2, fifteen 4, a pair is 6 and a run of 3 is 9."
 * Pairs and runs of the same length are counted together ("three pairs is 6", "two runs of 3 is 12").
 */
export function countAloud(score: ShowScore): string {
  if (score.total === 0) return 'Nothing scores.';
  const phrases: string[] = [];
  let total = 0;
  const items = score.items;
  for (let i = 0; i < items.length; ) {
    const item = items[i];
    let j = i + 1;
    if (item.kind === 'pair' || item.kind === 'run') {
      while (j < items.length && items[j].kind === item.kind && items[j].cards.length === item.cards.length) j++;
    }
    for (let k = i; k < j; k++) total += items[k].points;
    const n = j - i;
    const many = COUNT_WORDS[n] ?? String(n);
    switch (item.kind) {
      case 'fifteen':
        phrases.push(`fifteen ${total}`);
        break;
      case 'pair':
        phrases.push(n === 1 ? `a pair is ${total}` : `${many} pairs is ${total}`);
        break;
      case 'run':
        phrases.push(`${many} run${n === 1 ? '' : 's'} of ${item.cards.length} is ${total}`);
        break;
      case 'flush':
        phrases.push(`a flush is ${total}`);
        break;
      case 'nobs':
        phrases.push(`his nobs is ${total}`);
        break;
    }
    i = j;
  }
  const last = phrases.pop()!;
  const text = phrases.length ? `${phrases.join(', ')} and ${last}` : last;
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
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
