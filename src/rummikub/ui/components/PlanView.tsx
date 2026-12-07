// A play shown as a few steps, then the table as it should look afterwards.
import { meldValue } from '../../core/sets.ts';
import type { Tile } from '../../core/tiles.ts';
import type { Explanation, Step } from '../../solver/explain.ts';
import { listTiles } from '../../play/session.ts';
import { SetView, TableSets, setName } from './Tiles.tsx';

/** "your red 5", "your red 5 and the freed joker": rack tiles, and jokers freed by a swap this turn. */
function yours(tiles: readonly Tile[], freed: ReadonlySet<Tile> | undefined): string {
  const mine = tiles.filter((t) => !freed?.has(t));
  const loose = tiles.length - mine.length;
  const parts = [...(mine.length ? [`your ${listTiles(mine)}`] : []), ...(loose ? [loose === 1 ? 'the freed joker' : 'the freed jokers'] : [])];
  return parts.join(' and ');
}

function StepView({ step, freed }: { readonly step: Step; readonly freed?: ReadonlySet<Tile> }) {
  switch (step.type) {
    case 'meld':
      return (
        <>
          <p>Put down your initial meld from your rack ({meldValue(step.sets)} points):</p>
          <div class="plan-sets">{step.sets.map((s, i) => <SetView key={i} set={s} size="xs" mark={new Set(s)} />)}</div>
        </>
      );
    case 'add':
      return (
        <>
          <p>Add {yours(step.tiles, freed)} to the {setName(step.set)}:</p>
          <div class="plan-sets"><SetView set={step.result} size="xs" mark={new Set(step.tiles)} /></div>
        </>
      );
    case 'new':
      return (
        <>
          <p>Put down a new set from your rack{step.set.some((t) => freed?.has(t)) ? ' (with the freed joker)' : ''}:</p>
          <div class="plan-sets"><SetView set={step.set} size="xs" mark={new Set(step.set)} /></div>
        </>
      );
    case 'rearrange': {
      const names = step.from.map((set) => `the ${setName(set)}`);
      const sets = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
      const mark = new Set(step.tiles);
      return (
        <>
          <p>
            Take apart {sets}
            {step.tiles.length ? <>, add {yours(step.tiles, freed)},</> : null} and make {step.into.length === 1 ? 'this set' : `these ${step.into.length} sets`}:
          </p>
          <div class="plan-sets">
            <span class="plan-label">Before</span>
            {step.from.map((s, i) => <SetView key={i} set={s} size="xs" dim />)}
          </div>
          <div class="plan-sets">
            <span class="plan-label">After</span>
            {step.into.map((s, i) => <SetView key={i} set={s} size="xs" mark={mark} />)}
          </div>
        </>
      );
    }
    case 'swap':
      return (
        <>
          <p>Swap your {listTiles([step.tile])} for the joker in the {setName(step.before)}. The joker has to go back on the table this turn:</p>
          <div class="plan-sets">
            <span class="plan-label">Before</span>
            <SetView set={step.before} size="xs" dim />
          </div>
          <div class="plan-sets">
            <span class="plan-label">After</span>
            <SetView set={step.after} size="xs" mark={new Set([step.tile])} />
          </div>
        </>
      );
  }
}

interface PlanViewProps {
  readonly explanation: Explanation;
  /** Show the whole table afterwards too. */
  readonly table?: boolean;
}

export function PlanView({ explanation, table = true }: PlanViewProps) {
  const fromRack = new Set(explanation.table.flatMap((s) => [...s.fromRack]));
  return (
    <div class="stack tight">
      <ol class="plan-steps">
        {explanation.steps.map((step, i) => <li key={i}><StepView step={step} freed={explanation.freed} /></li>)}
      </ol>
      {table ? (
        <details class="plan-table">
          <summary>The whole table afterwards</summary>
          <p class="tiny muted">Your tiles are ringed. Faded sets stay as they are.</p>
          <TableSets sets={explanation.table.map((s) => s.tiles)} size="xs" mark={fromRack}
            dimmed={(i) => !explanation.table[i].changed} label="The table afterwards" />
        </details>
      ) : null}
    </div>
  );
}
