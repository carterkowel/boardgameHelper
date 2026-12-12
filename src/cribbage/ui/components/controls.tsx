// Small shared controls: segmented buttons, checkboxes, a bottom sheet, a number keypad and number-box cleaning.
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { SPEED_OPTIONS, useSettings } from '../../../app/settings.ts';

/** How quickly the computer plays (both games), from the settings. */
export function SpeedPicker() {
  const [settings, update] = useSettings();
  return (
    <div class="row between nowrap">
      <span>Computer speed</span>
      <Segmented label="Computer speed" value={settings.gameSpeed} options={SPEED_OPTIONS} onChange={(gameSpeed) => update({ gameSpeed })} />
    </div>
  );
}

interface SegmentedProps<T extends string> {
  readonly options: readonly { readonly value: T; readonly label: ComponentChildren }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly label: string;
}

export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface CheckProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: ComponentChildren;
  readonly hint?: ComponentChildren;
}

export function Check({ checked, onChange, label, hint }: CheckProps) {
  return (
    <label class="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
      <span class="check-text">
        <span>{label}</span>
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  );
}

interface SheetProps {
  readonly title: ComponentChildren;
  readonly onClose: () => void;
  readonly children: ComponentChildren;
}

/** A panel that slides up from the bottom of the screen. */
export function Sheet({ title, onClose, children }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="sheet-header">
          <h2>{title}</h2>
          <button type="button" class="btn small" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

interface KeypadProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit: () => void;
  readonly submitLabel?: string;
  readonly maxDigits?: number;
}

/** A big-button number pad for entering points. */
export function Keypad({ value, onChange, onSubmit, submitLabel = 'OK', maxDigits = 2 }: KeypadProps) {
  const press = (d: string) => {
    const next = value === '0' ? d : value + d;
    if (next.length <= maxDigits) onChange(next);
  };
  return (
    <div class="stack tight">
      <div class="keypad-display" aria-live="polite">{value || '0'}</div>
      <div class="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" onClick={() => press(d)}>{d}</button>
        ))}
        <button type="button" onClick={() => onChange(value.slice(0, -1))} aria-label="Delete">⌫</button>
        <button type="button" onClick={() => press('0')}>0</button>
        <button type="button" class="primary" onClick={onSubmit}>{submitLabel}</button>
      </div>
    </div>
  );
}

/**
 * For number boxes: keep only the digits typed (at most `maxLength`, and no more than `max`), and put the
 * cleaned value back in the box. Preact skips the update when the cleaned value hasn't changed, so without
 * this the box could show "124" while the app uses 12.
 */
export function digitsOf(input: HTMLInputElement, maxLength: number, max = Infinity): string {
  let clean = input.value.replace(/\D/g, '').slice(0, maxLength);
  if (clean !== '' && Number(clean) > max) clean = String(max);
  if (input.value !== clean) input.value = clean;
  return clean;
}

/** Format a probability as a percentage, e.g. 0.5634 → "56%". */
export function percent(p: number, decimals = 0): string {
  return `${(p * 100).toFixed(decimals)}%`;
}

/** Format a signed number, e.g. 1.234 → "+1.23". */
export function signed(x: number, decimals = 2): string {
  const s = x.toFixed(decimals);
  return x > 0 && Number(s) !== 0 ? `+${s}` : Number(s) === 0 ? (0).toFixed(decimals) : s.replace('-', '−');
}
