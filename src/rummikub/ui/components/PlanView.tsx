// A play shown as a few steps, then the table as it should look afterwards.
import { meldValue } from '../../core/sets.ts';
import type { Explanation, Step } from '../../solver/explain.ts';
import { listTiles } from '../../play/session.ts';
import { SetView, TableSets, setName } from './Tiles.tsx';

function StepView({ step }: { readonly step: Step }) {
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
          <p>Add your {listTiles(step.tiles)} to the {setName(step.set)}:</p>
          <div class="plan-sets"><SetView set={step.result} size="xs" mark={new Set(step.tiles)} /></div>
        </>
      );
    case 'new':
      return (
        <>
          <p>Put down a new set from your rack:</p>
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
            {step.tiles.length ? <>, add your {listTiles(step.tiles)},</> : null} and make {step.into.length === 1 ? 'this set' : `these ${step.into.length} sets`}:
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
        {explanation.steps.map((step, i) => <li key={i}><StepView step={step} /></li>)}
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
