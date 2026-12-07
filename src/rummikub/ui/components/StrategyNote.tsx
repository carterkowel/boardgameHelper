// "Should you play it all?" The play the best strategy from the simulations would make instead of putting
// down as many tiles as possible (no scoring: going out first is all that counts).
import { STRATEGIES, type StrategyKey } from '../../ai/bots.ts';
import type { Tile } from '../../core/tiles.ts';
import { strategyResult } from '../../data/stats.ts';
import type { StrategyResult } from '../../data/statsTypes.ts';
import type { SlowPlay } from '../../play/session.ts';
import { PlanView } from './PlanView.tsx';

export type Verdict = 'better' | 'worse' | 'same';

/** Whether a beat b beyond chance (two standard errors of the difference). */
export function compare(a: StrategyResult, b: StrategyResult): Verdict {
  const diff = a.winRate - b.winRate;
  const se = Math.sqrt(a.se ** 2 + b.se ** 2);
  return diff > 2 * se ? 'better' : diff < -2 * se ? 'worse' : 'same';
}

/** How a strategy did against playing the most, both against opponents that play `opponents`. */
export function verdictOf(key: StrategyKey, players: number, opponents = 'most'): { verdict: Verdict; mine: StrategyResult; most: StrategyResult } | null {
  const mine = strategyResult(key, players, opponents);
  const most = strategyResult('most', players, opponents);
  if (!mine || !most) return null;
  return { verdict: compare(mine, most), mine, most };
}

export const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

interface SlowPlayViewProps {
  readonly slow: SlowPlay;
  readonly players: number;
  /** Tiles in the play that gets the most down. */
  readonly most: number;
  readonly onSelect?: (tiles: readonly Tile[]) => void;
}

export function SlowPlayView({ slow, players, most, onSelect }: SlowPlayViewProps) {
  const info = STRATEGIES.find((s) => s.key === slow.key);
  const v = verdictOf(slow.key, players);
  const n = slow.explanation?.played.length ?? 0;
  return (
    <div class="slow-play stack tight">
      <div class="row between">
        <h3 style={{ margin: 0 }}>Or play it slow</h3>
        {slow.explanation && onSelect ? (
          <button type="button" class="btn small" onClick={() => onSelect(slow.explanation!.played)}>Select {n === 1 ? 'it' : 'them'}</button>
        ) : null}
      </div>
      {v && info ? (
        <p class="small" style={{ margin: 0 }}>
          With {players} players, the strategy that won most often in simulated games was <strong>{info.name.toLowerCase()}</strong>:{' '}
          {pct(v.mine.winRate)} of games, against {pct(v.most.winRate)} for always playing the most.
        </p>
      ) : null}
      {slow.explanation ? (
        <>
          <p class="small" style={{ margin: 0 }}>
            It would play {n === 1 ? 'just 1 tile' : `${n} tiles`} here instead of {most}, and keep the rest for later turns:
          </p>
          <PlanView explanation={slow.explanation} table={false} />
        </>
      ) : (
        <p class="small" style={{ margin: 0 }}>It would draw a tile this turn and keep everything back for later, so its joker isn’t given away.</p>
      )}
    </div>
  );
}
