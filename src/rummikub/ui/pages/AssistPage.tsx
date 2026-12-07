// Help with a real game: enter your rack and the table, and see whether you can meld and your best play.
import { useMemo, useState } from 'preact/hooks';
import { loadJson, saveJson } from '../../../app/storage.ts';
import { rummikubRules, useSettings } from '../../../app/settings.ts';
import { Check, Segmented, Sheet } from '../../../cribbage/ui/components/controls.tsx';
import { type TableSet, displayOrder, isValidSet } from '../../core/sets.ts';
import { type Tile, JOKER_INDEX, TILES, countsOf } from '../../core/tiles.ts';
import type { Arrangement } from '../../solver/arrange.ts';
import { meldOptions } from '../../solver/meld.ts';
import { hintFor, positionOf } from '../../play/session.ts';
import { PlanView } from '../components/PlanView.tsx';
import { ScanTilesButton } from '../components/ScanTiles.tsx';
import { SlowPlayView } from '../components/StrategyNote.tsx';
import { TilePicker } from '../components/TilePicker.tsx';
import { RackView, SORT_OPTIONS, SetView, TileView, setName } from '../components/Tiles.tsx';

interface Saved {
  readonly rack: readonly number[];
  readonly table: readonly (readonly number[])[];
  readonly melded: boolean;
  readonly players: number;
}

const KEY = 'rummikub:assist';
const EMPTY: Saved = { rack: [], table: [], melded: false, players: 4 };

function load(): Saved {
  const saved = loadJson<Saved>(KEY, EMPTY);
  return Array.isArray(saved.rack) && Array.isArray(saved.table) ? { ...EMPTY, ...saved } : EMPTY;
}

/** The tiles of each set in an arrangement, taken from the rack. */
function setsFrom(arrangement: Arrangement, rack: readonly Tile[]): TableSet[] {
  const pool = rack.slice();
  return arrangement.sets.map((set) => set.cells.map((cell) => {
    const kind = cell.joker ? JOKER_INDEX : cell.kind;
    const i = pool.findIndex((t) => (kind === JOKER_INDEX ? t.joker : !t.joker && t.kind === kind));
    return pool.splice(i, 1)[0];
  }));
}

type Editing = { readonly what: 'rack'; readonly drew?: boolean } | { readonly what: 'set'; readonly index: number | null };

export function AssistPage() {
  const [settings, update] = useSettings();
  const [saved, setSaved] = useState<Saved>(load);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [asked, setAsked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const rack = useMemo(() => saved.rack.map((id) => TILES[id]), [saved.rack]);
  const table = useMemo(() => saved.table.map((set) => set.map((id) => TILES[id])), [saved.table]);
  const save = (patch: Partial<Saved>) => {
    const next = { ...saved, ...patch };
    setSaved(next);
    saveJson(KEY, next);
    setAsked(false);
    setMessage(null);
  };
  const setRack = (tiles: readonly Tile[]) => save({ rack: tiles.map((t) => t.id) });
  const setTable = (sets: readonly TableSet[]) => save({ table: sets.map((s) => s.map((t) => t.id)) });

  return (
    <div class="stack">
      <p class="muted small">
        Enter your tiles and what’s on the table. The helper finds the play that gets the most tiles down, rearranging the table if that helps, and explains it step by step.
      </p>

      <section class="panel stack tight">
        <div class="row between">
          <h2 style={{ margin: 0 }}>Your rack · {rack.length}</h2>
          <Segmented label="Sort tiles" value={settings.rummikubSort} onChange={(rummikubSort) => update({ rummikubSort })}
            options={SORT_OPTIONS} />
        </div>
        <RackView tiles={rack} sort={settings.rummikubSort} onTap={(t) => setRack(rack.filter((x) => x !== t))}
          empty="No tiles yet." label="Your rack (tap a tile to remove it)" />
        <div class="row">
          <button type="button" class="btn small primary" onClick={() => setEditing({ what: 'rack' })}>Add tiles</button>
          <ScanTilesButton mode="rack" rack={rack} table={table} onUse={setRack} />
          {rack.length ? <span class="tiny muted">Tap a tile to remove it.</span> : null}
        </div>
      </section>

      <section class="panel stack tight">
        <h2 style={{ margin: 0 }}>The table · {table.length} set{table.length === 1 ? '' : 's'}</h2>
        {table.length === 0 ? <p class="small muted" style={{ margin: 0 }}>No sets yet. Leave it empty if nobody has melded.</p> : null}
        <div>
          {table.map((set, i) => (
            <div key={i} class="set-row">
              <SetView set={set} size="sm" />
              <span class="grow" />
              <button type="button" class="btn small" onClick={() => setEditing({ what: 'set', index: i })} aria-label={`Change ${setName(set)}`}>Edit</button>
            </div>
          ))}
        </div>
        <div class="row">
          <button type="button" class="btn small primary" onClick={() => setEditing({ what: 'set', index: null })}>Add a set</button>
          <ScanTilesButton mode="table" rack={rack} table={table} onUse={setTable} />
          {table.length ? (
            <button type="button" class="btn small" onClick={() => {
              if (window.confirm('Clear the table? Your rack stays.')) setTable([]);
            }}>Clear the table</button>
          ) : null}
        </div>
      </section>

      <section class="panel stack tight">
        <Check checked={saved.melded} onChange={(melded) => save({ melded })} label="I’ve made my initial meld"
          hint={`Before it, your first play has to be sets from your own rack worth ${settings.rummikubMeldPoints} points.`} />
        <div class="row">
          <span class="small">Players</span>
          <Segmented label="Players" value={String(saved.players)} onChange={(v) => save({ players: Number(v) })}
            options={[{ value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }]} />
        </div>
      </section>

      <button type="button" class="btn primary big" disabled={rack.length === 0} onClick={() => setAsked(true)}>Find my move</button>
      {message ? <p class="notice good small" role="status">{message}</p> : null}

      {asked ? (
        <Results rack={rack} table={table} melded={saved.melded} players={saved.players}
          onPlayed={(after) => {
            const onTable = new Set(after.flat());
            const left = rack.filter((t) => !onTable.has(t));
            save({ rack: left.map((t) => t.id), table: after.map((s) => s.map((t) => t.id)), melded: true });
            setMessage(left.length
              ? 'Done: your rack and the table are updated. When the others have played, change the sets they changed, then find your next move.'
              : 'Your rack is empty: you win!');
          }}
          onDrew={() => setEditing({ what: 'rack', drew: true })} />
      ) : null}

      <div class="row between">
        <button type="button" class="btn small" onClick={() => {
          if (window.confirm('Clear your rack and the table?')) save({ rack: [], table: [], melded: false });
        }}>Start over</button>
        <a class="small" href="#/rummikub/rules">Rules used</a>
      </div>

      {editing?.what === 'rack' ? (
        <RackSheet rack={rack} table={table} drew={editing.drew} onChange={setRack} onClose={() => setEditing(null)} />
      ) : null}
      {editing?.what === 'set' ? (
        <SetSheet rack={rack} table={table} index={editing.index} onChange={setTable} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}

function RackSheet({ rack, table, drew, onChange, onClose }: {
  rack: readonly Tile[]; table: readonly TableSet[]; drew?: boolean; onChange: (rack: readonly Tile[]) => void; onClose: () => void;
}) {
  const used = new Set([...rack, ...table.flat()]);
  return (
    <Sheet title={drew ? 'Which tile did you draw?' : 'Add tiles to your rack'} onClose={onClose}>
      <div class="stack tight">
        <RackView tiles={rack} sort="color" onTap={(t) => onChange(rack.filter((x) => x !== t))} empty="Tap tiles below to add them." />
        <TilePicker used={used} onPick={(tile) => {
          onChange([...rack, tile]);
          if (drew) onClose();
        }} />
        <button type="button" class="btn primary" onClick={onClose}>Done</button>
      </div>
    </Sheet>
  );
}

function setProblem(tiles: readonly Tile[]): string | null {
  if (tiles.length === 0) return 'Tap tiles below to make a set.';
  if (tiles.length < 3) return 'A set needs at least 3 tiles.';
  return isValidSet(tiles) ? null : 'That isn’t a valid set: a run is 3 or more of one color in a row; a group is 3 or 4 of one number in different colors.';
}

function SetSheet({ rack, table, index, onChange, onClose }: {
  rack: readonly Tile[]; table: readonly TableSet[]; index: number | null; onChange: (table: readonly TableSet[]) => void; onClose: () => void;
}) {
  const [tiles, setTiles] = useState<readonly Tile[]>(index === null ? [] : table[index]);
  const others = table.filter((_, i) => i !== index);
  const used = new Set([...rack, ...others.flat(), ...tiles]);
  const problem = setProblem(tiles);
  const add = () => {
    const set = displayOrder(tiles);
    if (index === null) {
      onChange([...table, set]);
      setTiles([]);
    } else {
      onChange(table.map((s, i) => (i === index ? set : s)));
      onClose();
    }
  };
  return (
    <Sheet title={index === null ? 'Add a set on the table' : 'Change this set'} onClose={onClose}>
      <div class="stack tight">
        <div class="building" aria-label="The set so far">
          {tiles.map((t) => <TileView key={t.id} tile={t} size="md" onClick={() => setTiles(tiles.filter((x) => x !== t))} />)}
          {tiles.length === 0 ? <span class="small muted">Tap tiles below to add them; tap one here to take it out.</span> : null}
        </div>
        {tiles.length ? <p class={`small ${problem ? 'muted' : ''}`} style={{ margin: 0 }}>{problem ?? `✓ ${setName(displayOrder(tiles))}`}</p> : null}
        <TilePicker used={used} onPick={(tile) => setTiles([...tiles, tile])} />
        <div class="row">
          <button type="button" class="btn primary" disabled={problem !== null} onClick={add}>
            {index === null ? 'Add this set' : 'Save'}
          </button>
          {index !== null ? (
            <button type="button" class="btn danger" onClick={() => { onChange(others); onClose(); }}>Remove set</button>
          ) : null}
          <button type="button" class="btn" onClick={onClose}>Done</button>
        </div>
        {index === null && table.length ? <p class="tiny muted">{table.length} set{table.length === 1 ? '' : 's'} on the table so far.</p> : null}
      </div>
    </Sheet>
  );
}

function Results({ rack, table, melded, players, onPlayed, onDrew }: {
  rack: readonly Tile[]; table: readonly TableSet[]; melded: boolean; players: number;
  onPlayed: (after: readonly TableSet[]) => void; onDrew: () => void;
}) {
  const [settings] = useSettings();
  const rules = rummikubRules(settings);
  const result = useMemo(() => {
    const meld = melded ? null : meldOptions(countsOf(rack), rules.meldPoints);
    return { meld, hint: hintFor(positionOf(rack, table, melded, players, rules)) };
  }, [rack, table, melded, players, rules.meldPoints, rules.playAfterMeld, rules.freeJokers]);
  const { meld, hint } = result;
  const { explanation } = hint;
  const n = explanation?.played.length ?? 0;
  const sameMeld = meld?.fewest && meld.most && meld.fewest.tiles === meld.most.tiles && meld.fewest.points === meld.most.points;

  return (
    <div class="stack" aria-live="polite">
      {meld ? (
        <section class="panel stack tight">
          <h2>Can you make your initial meld?</h2>
          {meld.canMeld ? (
            <>
              <p class="notice good small">Yes. Your own sets can add up to {meld.bestPoints} points (you need {rules.meldPoints}).</p>
              {meld.fewest ? (
                <div>
                  <p class="small" style={{ margin: '0 0 4px' }}>
                    {sameMeld ? 'Your meld' : 'With the fewest tiles'}: {meld.fewest.tiles} tiles, {meld.fewest.points} points
                  </p>
                  <div class="plan-sets">{setsFrom(meld.fewest.arrangement, rack).map((s, i) => <SetView key={i} set={s} size="xs" />)}</div>
                </div>
              ) : null}
              {meld.most && !sameMeld ? (
                <div>
                  <p class="small" style={{ margin: '0 0 4px' }}>With the most tiles: {meld.most.tiles} tiles, {meld.most.points} points</p>
                  <div class="plan-sets">{setsFrom(meld.most.arrangement, rack).map((s, i) => <SetView key={i} set={s} size="xs" />)}</div>
                </div>
              ) : null}
            </>
          ) : (
            <p class="notice warn small">
              Not yet. The most your own sets add up to is {meld.bestPoints} point{meld.bestPoints === 1 ? '' : 's'}, and you need {rules.meldPoints}. Draw a tile.
            </p>
          )}
        </section>
      ) : null}

      <section class="panel stack tight">
        {explanation ? (
          <>
            <h2>Best play: {n} tile{n === 1 ? '' : 's'}{n === rack.length ? ' (you go out!)' : ''}</h2>
            <PlanView explanation={explanation} />
            {hint.slow ? <SlowPlayView slow={hint.slow} players={players} most={n} /> : null}
          </>
        ) : (
          <>
            <h2>No play: draw a tile</h2>
            <p class="small">
              {melded
                ? 'None of your tiles fit on the table, however it’s rearranged.'
                : 'You can’t play anything until you make your initial meld.'}
            </p>
          </>
        )}
        <div class="row">
          {explanation ? (
            <button type="button" class="btn primary" onClick={() => onPlayed(explanation.table.map((s) => s.tiles))}>I made this play</button>
          ) : null}
          <button type="button" class="btn" onClick={onDrew}>I drew a tile</button>
        </div>
        <p class="tiny muted">“I made this play” moves the tiles from your rack to the table as shown. Then enter what the others change.</p>
      </section>
    </div>
  );
}
