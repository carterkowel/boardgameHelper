import { useState } from 'preact/hooks';
import { BUBBY_STYLES, DEFAULT_SETTINGS, bubbyPatch, useSettings } from '../../../app/settings.ts';
import { removeKey } from '../../../app/storage.ts';
import { STORAGE_KEYS } from '../../../rummikub/play/session.ts';
import { TRAINER_KEY } from '../../../rummikub/trainer/drills.ts';
import { RummikubLevelPicker } from '../../../rummikub/ui/components/LevelPicker.tsx';
import { RummikubRulesControls } from '../../../rummikub/ui/components/RulesControls.tsx';
import { Check, Segmented, SpeedPicker } from '../components/controls.tsx';
import { LevelPicker, ThemePicker } from '../components/pickers.tsx';

export function SettingsPage() {
  const [settings, update] = useSettings();
  const [message, setMessage] = useState('');

  const reset = (what: string, keys: string[]) => {
    if (!window.confirm(`Reset ${what}? This can't be undone.`)) return;
    keys.forEach(removeKey);
    setMessage(`Reset ${what}.`);
  };

  return (
    <div class="stack">
      <section class="panel stack tight">
        <h2>You</h2>
        <label class="field">
          <span>Your name</span>
          <input class="input" value={settings.playerName} maxLength={20}
            onInput={(e) => update({ playerName: e.currentTarget.value })} />
        </label>
      </section>

      <section class="panel stack tight">
        <h2>Easy play</h2>
        <Check checked={settings.bubby} onChange={(on) => update(bubbyPatch(on, settings))} label="Bubby mode"
          hint="Easy games against the computer: big cards, tiles and writing, only what you need, no hints, and the computer plays slowly. You count your own hands on a big number pad." />
        {settings.bubby ? (
          <div class="stack tight">
            <div class="row between nowrap">
              <span>Bubby style</span>
              <Segmented label="Bubby style" value={settings.bubbyStyle} options={BUBBY_STYLES} onChange={(bubbyStyle) => update({ bubbyStyle })} />
            </div>
            <p class="tiny muted" style={{ margin: 0 }}>
              {settings.bubbyStyle === 'oneScreen'
                ? 'One screen: the game fills the screen, with no scrolling and no tabs. Quit takes you back.'
                : 'Bigger: the usual pages with everything made bigger. You scroll to see it all.'}
            </p>
          </div>
        ) : null}
        <SpeedPicker />
        <p class="tiny muted">How long the computer pauses before each move, in both games.</p>
      </section>

      <section class="panel stack tight">
        <h2>Cribbage rules</h2>
        <Check checked={settings.muggins} onChange={(muggins) => update({ muggins })} label="Muggins"
          hint="If you count your hand short, your opponent claims the points you missed. Used when you count your own hands." />
        <Check checked={settings.countOwnHands} onChange={(countOwnHands) => update({ countOwnHands })} label="Count my own hands"
          hint="In games against the computer, you enter what your hand and crib are worth before seeing the answer." />
        <p class="tiny muted">Always two players, to 121, with skunks (below 91) and double skunks (below 61).</p>
      </section>

      <section class="panel stack tight">
        <h2>Playing cribbage against the computer</h2>
        <Check checked={settings.hints} onChange={(hints) => update({ hints })} label="Offer hints" hint="A Hint button during your turns." />
        <h3 style={{ marginTop: '6px' }}>Default skill level</h3>
        <LevelPicker value={settings.botLevel} onChange={(botLevel) => update({ botLevel })} />
      </section>

      <section class="panel stack tight">
        <h2>Cribbage board</h2>
        <ThemePicker value={settings.boardTheme} onChange={(boardTheme) => update({ boardTheme })} />
      </section>

      <section class="panel stack tight">
        <h2>Rummikub against the computer</h2>
        <div class="row">
          <span class="small">Players</span>
          <Segmented label="Rummikub players" value={String(settings.rummikubPlayers)} onChange={(v) => update({ rummikubPlayers: Number(v) })}
            options={[{ value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }]} />
        </div>
        <Check checked={settings.rummikubHints} onChange={(rummikubHints) => update({ rummikubHints })} label="Offer hints" hint="A Hint button during your turns." />
        <Check checked={settings.rummikubScoring} onChange={(rummikubScoring) => update({ rummikubScoring })} label="Keep score"
          hint="Others lose what’s left on their racks and the winner gains it. Off: the first to go out wins." />
        <h3 style={{ marginTop: '6px' }}>Default skill level</h3>
        <RummikubLevelPicker value={settings.rummikubLevel} onChange={(rummikubLevel) => update({ rummikubLevel })} players={settings.rummikubPlayers} />
      </section>

      <section class="panel stack tight">
        <h2>Rummikub table rules</h2>
        <RummikubRulesControls />
      </section>

      <section class="panel stack tight">
        <h2>Saved data</h2>
        <p class="small muted">Everything is stored in this browser only.</p>
        <div class="row">
          <button type="button" class="btn small" onClick={() => reset('your saved cribbage game', ['play:session'])}>Forget cribbage game</button>
          <button type="button" class="btn small" onClick={() => reset('your cribbage records', ['play:records'])}>Reset cribbage records</button>
          <button type="button" class="btn small" onClick={() => reset('cribbage trainer statistics', ['trainer:stats'])}>Reset cribbage trainer</button>
          <button type="button" class="btn small" onClick={() => reset('the score tracker', ['tracker'])}>Reset tracker</button>
          <button type="button" class="btn small" onClick={() => reset('your saved Rummikub game', [STORAGE_KEYS.session])}>Forget Rummikub game</button>
          <button type="button" class="btn small" onClick={() => reset('your Rummikub records', [STORAGE_KEYS.records])}>Reset Rummikub records</button>
          <button type="button" class="btn small" onClick={() => reset('the Rummikub running score', [STORAGE_KEYS.running])}>Reset Rummikub running score</button>
          <button type="button" class="btn small" onClick={() => reset('Rummikub trainer statistics', [TRAINER_KEY])}>Reset Rummikub trainer</button>
          <button type="button" class="btn small" onClick={() => reset('the Rummikub rack and table you entered', ['rummikub:assist'])}>Clear “Find my move”</button>
          <button type="button" class="btn small danger" onClick={() => {
            if (!window.confirm('Reset all settings to their defaults?')) return;
            update(DEFAULT_SETTINGS);
            setMessage('Settings reset.');
          }}>Reset settings</button>
        </div>
        {message ? <p class="notice good small">{message}</p> : null}
      </section>
    </div>
  );
}
