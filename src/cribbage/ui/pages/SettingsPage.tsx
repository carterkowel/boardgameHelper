import { useState } from 'preact/hooks';
import { DEFAULT_SETTINGS, useSettings } from '../../../app/settings.ts';
import { removeKey } from '../../../app/storage.ts';
import { SCAN_MODELS } from '../../vision/scan.ts';
import { Check } from '../components/controls.tsx';
import { LevelPicker, ThemePicker } from '../components/pickers.tsx';

export function SettingsPage() {
  const [settings, update] = useSettings();
  const [showKey, setShowKey] = useState(false);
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
        <h2>Rules</h2>
        <Check checked={settings.muggins} onChange={(muggins) => update({ muggins })} label="Muggins"
          hint="If you count your hand short, your opponent claims the points you missed. Used when you count your own hands." />
        <Check checked={settings.countOwnHands} onChange={(countOwnHands) => update({ countOwnHands })} label="Count my own hands"
          hint="In games against the computer, you enter what your hand and crib are worth before seeing the answer." />
        <p class="tiny muted">Always two players, to 121, with skunks (below 91) and double skunks (below 61).</p>
      </section>

      <section class="panel stack tight">
        <h2>Playing the computer</h2>
        <Check checked={settings.hints} onChange={(hints) => update({ hints })} label="Offer hints" hint="A Hint button during your turns." />
        <h3 style={{ marginTop: '6px' }}>Default skill level</h3>
        <LevelPicker value={settings.botLevel} onChange={(botLevel) => update({ botLevel })} />
      </section>

      <section class="panel stack tight">
        <h2>Board</h2>
        <ThemePicker value={settings.boardTheme} onChange={(boardTheme) => update({ boardTheme })} />
      </section>

      <section class="panel stack tight">
        <h2>Camera scanning</h2>
        <p class="small">
          Scanning sends your photo to Claude, Anthropic’s AI model, which reads the cards. It needs your own Anthropic API key.
          Create one at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">console.anthropic.com</a>,
          ideally with a small monthly spend limit.
        </p>
        <label class="field">
          <span>Anthropic API key</span>
          <div class="row nowrap">
            {showKey ? (
              <input class="input grow" type="text" value={settings.apiKey} autoComplete="off" spellcheck={false}
                placeholder="sk-ant-…" onInput={(e) => update({ apiKey: e.currentTarget.value.trim() })} />
            ) : (
              <input class="input grow" type="password" value={settings.apiKey} autoComplete="off" spellcheck={false}
                placeholder="sk-ant-…" onInput={(e) => update({ apiKey: e.currentTarget.value.trim() })} />
            )}
            <button type="button" class="btn small" onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide' : 'Show'}</button>
          </div>
        </label>
        <label class="field">
          <span>Model</span>
          <select class="select" value={settings.visionModel} onChange={(e) => update({ visionModel: e.currentTarget.value })}>
            {SCAN_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.cost}</option>)}
          </select>
        </label>
        <p class="tiny muted">
          The key is saved only in this browser on this device, and this app sends it only to Anthropic. Anyone who can use
          this browser could read it, so don’t set it on a shared device. Other websites at this same address (such as other
          GitHub Pages sites on the same account) could read it too. A key with a small spend limit keeps any risk small.
          Remove it here at any time.
        </p>
        {settings.apiKey ? (
          <button type="button" class="btn small danger" onClick={() => update({ apiKey: '' })}>Remove key</button>
        ) : null}
      </section>

      <section class="panel stack tight">
        <h2>Saved data</h2>
        <p class="small muted">Everything is stored in this browser only.</p>
        <div class="row">
          <button type="button" class="btn small" onClick={() => reset('your saved game', ['play:session'])}>Forget saved game</button>
          <button type="button" class="btn small" onClick={() => reset('your win/loss records', ['play:records'])}>Reset records</button>
          <button type="button" class="btn small" onClick={() => reset('trainer statistics', ['trainer:stats'])}>Reset trainer</button>
          <button type="button" class="btn small" onClick={() => reset('the score tracker', ['tracker'])}>Reset tracker</button>
          <button type="button" class="btn small danger" onClick={() => {
            if (!window.confirm('Reset all settings to their defaults? (Your API key will be removed.)')) return;
            update(DEFAULT_SETTINGS);
            setMessage('Settings reset.');
          }}>Reset settings</button>
        </div>
        {message ? <p class="notice good small">{message}</p> : null}
      </section>
    </div>
  );
}
