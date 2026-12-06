// "Scan" button: take a photo, let Claude read the cards, then confirm before they're used.
import { useEffect, useRef, useState } from 'preact/hooks';
import { CameraIcon } from '../../../app/icons.tsx';
import { href } from '../../../app/router.ts';
import { useSettings } from '../../../app/settings.ts';
import { type ScanResult, type ScannedCard, prepareImage, scanCards } from '../../vision/scan.ts';
import { Sheet } from './controls.tsx';
import { PlayingCard } from './PlayingCard.tsx';

type ScanState =
  | { readonly step: 'idle' }
  | { readonly step: 'setup' }
  | { readonly step: 'reading'; readonly preview: string }
  | { readonly step: 'done'; readonly preview: string; readonly result: ScanResult }
  | { readonly step: 'error'; readonly preview: string; readonly message: string };

interface ScanButtonProps {
  /** What the photo should contain, e.g. "6 cards". Helps the model. */
  readonly expected: string;
  readonly onCards: (cards: readonly ScannedCard[]) => void;
}

export function ScanButton({ expected, onCards }: ScanButtonProps) {
  const [settings] = useSettings();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<ScanState>({ step: 'idle' });
  const preview = 'preview' in state ? state.preview : null;
  // The scan in progress. Closing the sheet or starting another scan cancels it, and any answer that
  // arrives for a scan that isn't the latest is ignored (it would bring the sheet back with the wrong cards).
  const current = useRef<{ id: number; controller: AbortController | null }>({ id: 0, controller: null });

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const cancel = () => {
    current.current.id++;
    current.current.controller?.abort();
    current.current.controller = null;
  };
  useEffect(() => cancel, []); // leaving the page cancels too

  const start = () => {
    if (!settings.apiKey) setState({ step: 'setup' });
    else input.current?.click();
  };

  const read = async (file: File) => {
    cancel();
    const id = current.current.id;
    const controller = new AbortController();
    current.current.controller = controller;
    const url = URL.createObjectURL(file);
    setState({ step: 'reading', preview: url });
    try {
      const image = await prepareImage(file);
      if (current.current.id !== id) return;
      const result = await scanCards(image, { apiKey: settings.apiKey, model: settings.visionModel, expected, signal: controller.signal });
      if (current.current.id !== id) return;
      setState({ step: 'done', preview: url, result });
    } catch (error) {
      if (current.current.id !== id) return;
      setState({ step: 'error', preview: url, message: error instanceof Error ? error.message : String(error) });
    }
  };

  const close = () => {
    cancel();
    setState({ step: 'idle' });
  };

  return (
    <>
      <button type="button" class="btn small" onClick={start}><CameraIcon /> Scan</button>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void read(file);
        }} />
      {state.step === 'idle' ? null : (
        <Sheet title={state.step === 'setup' ? 'Set up scanning' : 'Scan cards'} onClose={close}>
          {state.step === 'setup' ? (
            <div class="stack">
              <p>Scanning uses Claude, Anthropic’s AI model, to read the cards in a photo. It needs your own Anthropic API key.</p>
              <p class="small muted">Add a key in Settings. It’s stored only on this device. Each photo costs about 3¢ with the default model.</p>
              <a class="btn primary" href={href('/settings')} onClick={close}>Open Settings</a>
            </div>
          ) : (
            <div class="stack">
              {preview ? <img src={preview} alt="Your photo" style={{ maxHeight: '200px', objectFit: 'contain', borderRadius: '10px', background: '#000' }} /> : null}
              {state.step === 'reading' ? <p class="notice">Reading your cards… this takes a few seconds.</p> : null}
              {state.step === 'error' ? <p class="notice bad">{state.message}</p> : null}
              {state.step === 'done' ? (
                <>
                  {state.result.cards.length === 0 ? (
                    <p class="notice warn">No cards found. Try again with the cards flat, face up and well lit.</p>
                  ) : (
                    <div class="stack tight">
                      <div class="card-row">
                        {state.result.cards.map((s) => (
                          <span key={s.card.id} class="stack tight" style={{ alignItems: 'center', gap: '2px' }}>
                            <PlayingCard card={s.card} highlight={s.unsure} />
                            <span class="tiny muted">{s.starter ? 'starter' : s.unsure ? 'unsure' : ''}</span>
                          </span>
                        ))}
                      </div>
                      {state.result.cards.some((s) => s.unsure) ? (
                        <p class="small muted">Cards outlined in yellow were hard to read. Check them after you tap “Use these cards”.</p>
                      ) : null}
                    </div>
                  )}
                  {state.result.notes ? <p class="small muted">{state.result.notes}</p> : null}
                </>
              ) : null}
              <div class="row">
                {state.step === 'done' && state.result.cards.length > 0 ? (
                  <button type="button" class="btn primary grow" onClick={() => { onCards(state.result.cards); close(); }}>Use these cards</button>
                ) : null}
                {state.step !== 'reading' ? (
                  <button type="button" class="btn grow" onClick={() => input.current?.click()}>Take another photo</button>
                ) : null}
              </div>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

/**
 * Fit scanned cards into slots: cards marked as the starter go to the starter slot (if there is one),
 * the rest fill the other slots in order.
 */
export function fitScan(scanned: readonly ScannedCard[], slotCount: number, starterSlot: number | null): (ScannedCard['card'] | null)[] {
  const slots: (ScannedCard['card'] | null)[] = new Array(slotCount).fill(null);
  const starter = starterSlot === null ? undefined : scanned.find((s) => s.starter);
  if (starter && starterSlot !== null) slots[starterSlot] = starter.card;
  const rest = scanned.filter((s) => s !== starter);
  let next = 0;
  for (let i = 0; i < slotCount && next < rest.length; i++) {
    if (i === starterSlot) continue;
    slots[i] = rest[next++].card;
  }
  // No card looked like the starter: the next card read goes there.
  if (starterSlot !== null && slots[starterSlot] === null && next < rest.length) slots[starterSlot] = rest[next].card;
  return slots;
}
