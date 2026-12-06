import { STRATEGIES } from '../../ai/bots.ts';
import { LEVELS, bestStrategy, type RummikubLevel } from '../../play/session.ts';

interface LevelPickerProps {
  readonly value: RummikubLevel;
  readonly onChange: (level: RummikubLevel) => void;
  /** Players in the game, to say which strategy the expert uses. */
  readonly players: number;
}

export function RummikubLevelPicker({ value, onChange, players }: LevelPickerProps) {
  const expert = STRATEGIES.find((s) => s.key === bestStrategy(players));
  return (
    <div class="stack tight" role="radiogroup" aria-label="Computer skill">
      {LEVELS.map((l) => (
        <label key={l.level} class="check" style={{ padding: '6px 0' }}>
          <input type="radio" name="rummikub-level" checked={l.level === value} onChange={() => onChange(l.level)} />
          <span class="check-text">
            <span><strong>{l.name}</strong></span>
            <small>{l.blurb}</small>
            {l.level === 'expert' && expert ? (
              <small>With {players} players that’s <strong>{expert.name.toLowerCase()}</strong>. {expert.description}</small>
            ) : null}
          </span>
        </label>
      ))}
    </div>
  );
}
