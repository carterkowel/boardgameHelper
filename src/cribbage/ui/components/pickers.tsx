// Choosing a board design and a computer skill level.
import { BOT_LEVELS, type BotLevel } from '../../ai/bots.ts';
import { Board } from './Board.tsx';
import { BOARD_THEMES, type BoardThemeId } from './boardThemes.ts';

export function ThemePicker({ value, onChange }: { readonly value: BoardThemeId; readonly onChange: (id: BoardThemeId) => void }) {
  return (
    <div class="theme-grid" role="group" aria-label="Board design">
      {BOARD_THEMES.map((t) => (
        <button key={t.id} type="button" class="theme-option" aria-pressed={t.id === value} onClick={() => onChange(t.id)}>
          <Board theme={t.id} scores={[67, 94]} backPegs={[59, 88]} legend={false} names={['Red', 'Blue']} />
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
}

export function LevelPicker({ value, onChange }: { readonly value: BotLevel; readonly onChange: (level: BotLevel) => void }) {
  return (
    <div class="stack tight" role="radiogroup" aria-label="Computer skill">
      {BOT_LEVELS.map((l) => (
        <label key={l.level} class="check" style={{ padding: '6px 0' }}>
          <input type="radio" name="bot-level" checked={l.level === value} onChange={() => onChange(l.level)} />
          <span class="check-text">
            <span><strong>{l.name}</strong></span>
            <small>{l.blurb}</small>
          </span>
        </label>
      ))}
    </div>
  );
}
