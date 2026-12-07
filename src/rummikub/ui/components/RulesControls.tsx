// The table rules you can change: the initial meld's points, playing on after it, and jokers on the table.
import { DEFAULT_SETTINGS, useSettings } from '../../../app/settings.ts';
import { Check, Segmented } from '../../../cribbage/ui/components/controls.tsx';

const MELD_OPTIONS = [20, 25, 30, 40, 50].map((n) => ({ value: String(n), label: String(n) }));

export function RummikubRulesControls() {
  const [settings, update] = useSettings();
  const house = settings.rummikubMeldPoints === DEFAULT_SETTINGS.rummikubMeldPoints
    && settings.rummikubPlayAfterMeld === DEFAULT_SETTINGS.rummikubPlayAfterMeld
    && settings.rummikubFreeJokers === DEFAULT_SETTINGS.rummikubFreeJokers;
  return (
    <div class="stack tight">
      <div class="stack tight">
        <span class="small">Points the initial meld needs (you play 30)</span>
        <Segmented label="Points the initial meld needs" value={String(settings.rummikubMeldPoints)} options={MELD_OPTIONS}
          onChange={(v) => update({ rummikubMeldPoints: Number(v) })} />
      </div>
      <Check checked={settings.rummikubPlayAfterMeld} onChange={(rummikubPlayAfterMeld) => update({ rummikubPlayAfterMeld })}
        label="Play on after your initial meld"
        hint="On, as you play: once your meld is down, you can add to and rearrange the table on the same turn. Off: the meld is your whole turn." />
      <Check checked={settings.rummikubFreeJokers} onChange={(rummikubFreeJokers) => update({ rummikubFreeJokers })}
        label="Jokers on the table move freely"
        hint="On, as you play: when you rearrange, any joker can move to another set (never to a rack). Off, the official rule: a joker stays the tile it stands for until someone swaps that tile in from their rack, and the freed joker must go back on the table that turn." />
      {house ? null : (
        <div class="row">
          <button type="button" class="btn small" onClick={() => update({
            rummikubMeldPoints: DEFAULT_SETTINGS.rummikubMeldPoints,
            rummikubPlayAfterMeld: DEFAULT_SETTINGS.rummikubPlayAfterMeld,
            rummikubFreeJokers: DEFAULT_SETTINGS.rummikubFreeJokers,
          })}>Back to your house rules</button>
        </div>
      )}
      <p class="tiny muted" style={{ margin: 0 }}>
        Used by Find my move, the hints, the trainer and new games against the computer. The strategy statistics were simulated with your house rules.
      </p>
    </div>
  );
}
