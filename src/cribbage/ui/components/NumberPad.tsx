// A big number pad, laid out like a phone's, for saying what a hand is worth without the phone's keyboard.

interface NumberPadProps {
  /** The number typed so far, as digits ('' for none). */
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label: string;
  /** Most digits. Typing past it starts a new number. */
  readonly maxDigits?: number;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function NumberPad({ value, onChange, label, maxDigits = 2 }: NumberPadProps) {
  const press = (digit: string) => {
    const next = value.length >= maxDigits || value === '0' ? digit : value + digit;
    onChange(next);
  };
  return (
    <div class="numpad" role="group" aria-label={label}>
      <div class="numpad-row">
        <span class="numpad-label">{label}</span>
        <output class={`numpad-show${value === '' ? ' empty' : ''}`} aria-live="polite">{value === '' ? '?' : value}</output>
      </div>
      <div class="numpad-keys">
        {KEYS.map((d) => <button key={d} type="button" class="numkey" onClick={() => press(d)}>{d}</button>)}
        <span aria-hidden="true" />
        <button type="button" class="numkey" onClick={() => press('0')}>0</button>
        <button type="button" class="numkey del" aria-label="Delete" disabled={value === ''} onClick={() => onChange(value.slice(0, -1))}>⌫</button>
      </div>
    </div>
  );
}
