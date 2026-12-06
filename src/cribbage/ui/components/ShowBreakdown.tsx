// The list of everything that scored in a hand or crib, grouped by kind.
import { SCORE_KINDS, type ScoreItem, type ScoreKind, type ShowScore } from '../../core/scoring.ts';
import { CardsText } from './PlayingCard.tsx';

const TITLES: Record<ScoreKind, string> = {
  fifteen: 'Fifteens',
  pair: 'Pairs',
  run: 'Runs',
  flush: 'Flush',
  nobs: 'Nobs',
};

export function describeGroup(kind: ScoreKind, items: readonly ScoreItem[]): string {
  const n = items.length;
  switch (kind) {
    case 'fifteen':
      return `${n} × fifteen for 2`;
    case 'pair':
      return n === 1 ? 'a pair' : n === 2 ? 'two pairs' : n === 3 ? 'three of a kind' : n === 4 ? 'three of a kind and a pair' : 'four of a kind';
    case 'run': {
      const length = items[0].cards.length;
      const times = n === 1 ? '' : n === 2 ? 'double ' : n === 3 ? 'triple ' : 'double double ';
      return `${times}run of ${length}`;
    }
    case 'flush':
      return `${items[0].cards.length}-card flush`;
    case 'nobs':
      return 'Jack of the starter’s suit';
  }
}

export function ShowBreakdown({ score }: { readonly score: ShowScore }) {
  if (score.total === 0) {
    return (
      <p class="muted small">
        Nothing scores. Players jokingly call this a “nineteen” hand, because no hand can score exactly 19.
      </p>
    );
  }
  return (
    <div>
      {SCORE_KINDS.map((kind) => {
        const items = score.items.filter((i) => i.kind === kind);
        if (items.length === 0) return null;
        return (
          <div class="bd-group" key={kind}>
            <span>
              <span class="bd-title">{TITLES[kind]}</span>{' '}
              <span class="muted small">{describeGroup(kind, items)}</span>
            </span>
            <span class="bd-points">{score.subtotals[kind]}</span>
            <div class="bd-items">
              {items.map((item, i) => (
                <span class="chip" key={i}>
                  <CardsText cards={item.cards} />
                  {items.length > 1 && kind !== 'pair' ? <span class="muted tiny">{item.points}</span> : null}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
