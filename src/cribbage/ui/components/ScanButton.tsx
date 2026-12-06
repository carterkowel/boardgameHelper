// "Scan" button: point the camera at your cards and the app reads them, right on the phone (nothing is
// uploaded). Cards are found one by one as their corners come into view; then you check them before
// they're used.
import { useEffect, useRef, useState } from 'preact/hooks';
import { CameraIcon } from '../../../app/icons.tsx';
import { type Card, cardLabel, cardName } from '../../core/cards.ts';
import { type Detection, cardOfClass, cardsFromDetections } from '../../vision/detect.ts';
import { type CardReader, type ReaderStatus, getCardReader, grabSquare, grabWhole, squareOf, whenReady } from '../../vision/reader.ts';
import { CardTracker } from '../../vision/tracker.ts';
import { Sheet } from './controls.tsx';
import { PlayingCard } from './PlayingCard.tsx';

/** A corner must score at least this in a camera frame to count towards finding its card. */
const LIVE_SCORE = 0.5;
/** A photo is read only once, so it needs a surer read. */
const PHOTO_SCORE = 0.55;

/** Look at most this often, to spare the battery: about 8 looks a second is plenty to find cards quickly. */
const FRAME_MS = 125;

/** Where the card model comes from and its licence. */
const MODEL_NOTICE = 'https://github.com/carterkowel/boardgameHelper/blob/main/src/cribbage/vision/model/NOTICE.md';

interface ScanButtonProps {
  /** How many cards there are room for. */
  readonly slotCount: number;
  /** Which slot holds the starter (the cut card), if there is one. */
  readonly starterSlot: number | null;
  readonly onCards: (slots: (Card | null)[]) => void;
}

export function ScanButton({ slotCount, starterSlot, onCards }: ScanButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class="btn small" onClick={() => setOpen(true)}><CameraIcon /> Scan</button>
      {open ? (
        <ScanSheet slotCount={slotCount} starterSlot={starterSlot} onClose={() => setOpen(false)}
          onUse={(cards, starter) => {
            onCards(fitScan(cards, starter, slotCount, starterSlot));
            setOpen(false);
          }} />
      ) : null}
    </>
  );
}

/**
 * Put scanned cards into slots: the starter (if chosen) into the starter slot, the others into the
 * remaining slots in order. With no starter chosen, a card left over goes to the starter slot.
 */
export function fitScan(cards: readonly Card[], starter: Card | null, slotCount: number, starterSlot: number | null): (Card | null)[] {
  const slots: (Card | null)[] = new Array(slotCount).fill(null);
  const hasStarter = starterSlot !== null && starter !== null && cards.includes(starter);
  if (hasStarter) slots[starterSlot] = starter;
  const rest = cards.filter((c) => !(hasStarter && c === starter));
  let next = 0;
  for (let i = 0; i < slotCount && next < rest.length; i++) {
    if (i !== starterSlot) slots[i] = rest[next++];
  }
  if (starterSlot !== null && slots[starterSlot] === null && next < rest.length) slots[starterSlot] = rest[next];
  return slots;
}

type Camera =
  | { readonly step: 'starting' }
  | { readonly step: 'on' }
  | { readonly step: 'unavailable'; readonly message: string };

/** The latest camera frame's corners, in the pixels of the viewfinder square. */
interface Sighting {
  readonly detections: readonly Detection[];
  readonly side: number;
  readonly ms: number;
}

interface ScanSheetProps {
  readonly slotCount: number;
  readonly starterSlot: number | null;
  readonly onClose: () => void;
  readonly onUse: (cards: readonly Card[], starter: Card | null) => void;
}

function ScanSheet({ slotCount, starterSlot, onClose, onUse }: ScanSheetProps) {
  const [reader, setReader] = useState<CardReader>(getCardReader);
  const status = useReaderStatus(reader);
  const ready = status.step === 'ready' ? status : null;
  const [camera, setCamera] = useState<Camera>({ step: 'starting' });
  const video = useRef<HTMLVideoElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const tracker = useRef(new CardTracker());
  const [found, setFound] = useState<readonly Card[]>([]);
  const [chosenStarter, setChosenStarter] = useState<Card | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [sighting, setSighting] = useState<Sighting | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [readingPhoto, setReadingPhoto] = useState(false);

  // The starter is the one you tap. Until then it's the last card found, when that fills the hand: show
  // your hand first, then the starter.
  const starter = starterSlot === null ? null
    : chosenStarter && found.includes(chosenStarter) ? chosenStarter
    : found.length === slotCount ? found[slotCount - 1] : null;

  const showFound = () => setFound([...tracker.current.found]);

  // Start the camera when the sheet opens; stop it when the sheet closes.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let closed = false;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera({ step: 'unavailable', message: window.isSecureContext ? 'This browser can’t use the camera.' : 'The camera only works when the site is opened over https.' });
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (closed || !video.current) {
          stop(); // the sheet closed while the camera was starting
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
        if (!closed) setCamera({ step: 'on' });
      } catch (error) {
        if (!closed) setCamera({ step: 'unavailable', message: cameraProblem(error) });
      }
    })();
    return () => {
      closed = true;
      stop();
    };
  }, []);

  // Read the camera picture over and over (one at a time) while scanning.
  useEffect(() => {
    if (!ready || camera.step !== 'on' || reviewing) return;
    let stopped = false;
    void (async () => {
      while (!stopped) {
        const view = video.current;
        const started = performance.now();
        let result;
        let side = 0;
        try {
          const frame = view ? grabSquare(view, ready.size) : null;
          if (!view || !frame) {
            await nextPaint();
            continue;
          }
          side = squareOf(view.videoWidth, view.videoHeight).side;
          result = await reader.detect(frame);
        } catch (error) {
          if (!stopped) setProblem(`Couldn’t read the cards: ${error instanceof Error ? error.message : String(error)}`);
          return;
        }
        if (stopped) return;
        setSighting({ detections: result.detections, side, ms: result.ms });
        const fresh = tracker.current.push(cardsFromDetections(result.detections.filter((d) => d.score >= LIVE_SCORE)));
        if (fresh.length > 0) {
          showFound();
          navigator.vibrate?.(30);
          if (tracker.current.found.length >= slotCount) {
            setReviewing(true);
            return;
          }
        }
        const rest = FRAME_MS - (performance.now() - started);
        if (rest > 0) await new Promise((resolve) => setTimeout(resolve, rest));
        await nextPaint();
      }
    })();
    return () => {
      stopped = true;
    };
  }, [ready, camera.step, reviewing, reader]);

  const readPhoto = async (file: File) => {
    setReadingPhoto(true);
    setProblem(null);
    try {
      const { size } = await whenReady(reader);
      const image = await createImageBitmap(file);
      const result = await reader.detect(grabWhole(image, size));
      image.close();
      tracker.current.add(cardsFromDetections(result.detections.filter((d) => d.score >= PHOTO_SCORE)).map((s) => s.card));
      showFound();
      setReviewing(true);
    } catch (error) {
      setProblem(`Couldn’t read the photo: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setReadingPhoto(false);
    }
  };

  const remove = (card: Card) => {
    tracker.current.remove(card);
    showFound();
  };

  const keepScanning = () => {
    tracker.current.clearRecent();
    setSighting(null);
    setReviewing(false);
  };

  const startOver = () => {
    tracker.current = new CardTracker();
    showFound();
    setChosenStarter(null);
    setSighting(null);
    setReviewing(false);
  };

  const live = camera.step !== 'unavailable' && !reviewing;
  const tooMany = found.length - slotCount;

  return (
    <Sheet title="Scan cards" onClose={onClose}>
      <div class="stack">
        <div class="scan-view" hidden={!live}>
          <video ref={video} class="scan-video" playsInline muted autoPlay />
          {sighting && live ? <Corners sighting={sighting} found={found} /> : null}
          {live && !ready && status.step !== 'failed' ? (
            <div class="scan-caption">{camera.step === 'starting' ? 'Starting the camera…' : 'Getting the card reader ready…'}</div>
          ) : null}
        </div>

        {status.step === 'loading' ? <LoadingNote fraction={status.fraction} /> : null}
        {status.step === 'failed' ? (
          <div class="notice bad stack tight">
            <span>The card reader didn’t load: {status.message}</span>
            <button type="button" class="btn small" onClick={() => setReader(getCardReader())}>Try again</button>
          </div>
        ) : null}
        {camera.step === 'unavailable' && !reviewing ? (
          <p class="notice warn">{camera.message} You can take a photo of your cards instead.</p>
        ) : null}
        {problem ? <p class="notice bad">{problem}</p> : null}

        {reviewing ? (
          <Review found={found} slotCount={slotCount} starterSlot={starterSlot} starter={starter}
            onStarter={(card) => setChosenStarter(card === starter ? null : card)} onRemove={remove} />
        ) : camera.step === 'on' && ready ? (
          <div class="stack tight">
            <p class="small">
              <strong>Found {found.length} of {slotCount}.</strong>{' '}
              {found.length === 0 ? 'Hold your cards up, fanned out so each corner shows.' : null}
              {found.length > 0 && starterSlot !== null && found.length < slotCount ? 'Show your hand first, then the starter.' : null}
            </p>
            {found.length > 0 ? (
              <div class="card-row tight">{found.map((card) => <PlayingCard key={card.id} card={card} size="sm" />)}</div>
            ) : null}
          </div>
        ) : null}

        {reviewing ? (
          <div class="stack tight">
            <button type="button" class="btn primary" disabled={found.length === 0 || tooMany > 0} onClick={() => onUse(found, starter)}>
              Use these cards
            </button>
            <div class="row nowrap">
              {camera.step === 'on' ? <button type="button" class="btn grow" onClick={keepScanning}>Keep scanning</button> : null}
              <button type="button" class="btn grow" onClick={startOver}>Start over</button>
            </div>
          </div>
        ) : (
          <div class="row nowrap">
            {camera.step === 'on' ? (
              <button type="button" class="btn primary grow" disabled={!ready} onClick={() => setReviewing(true)}>Done</button>
            ) : null}
            <button type="button" class={camera.step === 'unavailable' ? 'btn primary grow' : 'btn grow'}
              disabled={readingPhoto || status.step === 'failed'} onClick={() => photoInput.current?.click()}>
              {readingPhoto ? 'Reading the photo…' : camera.step === 'unavailable' ? 'Take a photo' : 'Use a photo'}
            </button>
          </div>
        )}
        <input ref={photoInput} type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) void readPhoto(file);
          }} />

        <p class="tiny muted">
          Reads the cards on this device: nothing is uploaded.
          {ready ? ` Using the ${ready.backend === 'webgpu' ? 'graphics chip' : 'processor'}${sighting ? `, ${Math.round(sighting.ms)} ms a look` : ''}.` : ''}
          {' '}<a href={MODEL_NOTICE} target="_blank" rel="noreferrer">About the card model</a> (AGPL-3.0).
        </p>
      </div>
    </Sheet>
  );
}

function useReaderStatus(reader: CardReader): ReaderStatus {
  const [status, setStatus] = useState(reader.status);
  useEffect(() => {
    setStatus(reader.status);
    return reader.subscribe(setStatus);
  }, [reader]);
  return status;
}

function LoadingNote({ fraction }: { readonly fraction: number }) {
  const percent = Math.round(fraction * 100);
  return (
    <div class="stack tight">
      <div class="progress" role="progressbar" aria-label="Downloading the card reader" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${percent}%` }} />
      </div>
      <p class="tiny muted">
        {percent < 100 ? `Downloading the card reader: ${percent}%. ` : 'Starting the card reader… '}
        The first time is a 12–16 MB download (Wi-Fi is best); after that it’s saved on this device.
      </p>
    </div>
  );
}

/** Boxes over the viewfinder around each corner the reader sees: green once the card is found. */
function Corners({ sighting, found }: { readonly sighting: Sighting; readonly found: readonly Card[] }) {
  const { side } = sighting;
  const font = side / 20;
  const line = side / 160;
  return (
    <svg class="scan-boxes" viewBox={`0 0 ${side} ${side}`} aria-hidden="true">
      {sighting.detections.filter((d) => d.score >= LIVE_SCORE).map((d, i) => {
        const card = cardOfClass(d.cls);
        const colour = found.includes(card) ? '#4cd18a' : '#ffd54a';
        return (
          <g key={i}>
            <rect x={d.x1} y={d.y1} width={d.x2 - d.x1} height={d.y2 - d.y1} rx={line * 2} fill="none" stroke={colour} stroke-width={line} />
            <text x={d.x1} y={Math.max(font, d.y1 - line * 2)} font-size={font} font-weight="700" fill={colour}
              stroke="#000" stroke-width={font / 7} paint-order="stroke">
              {cardLabel(card)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

interface ReviewProps {
  readonly found: readonly Card[];
  readonly slotCount: number;
  readonly starterSlot: number | null;
  readonly starter: Card | null;
  readonly onStarter: (card: Card) => void;
  readonly onRemove: (card: Card) => void;
}

function Review({ found, slotCount, starterSlot, starter, onStarter, onRemove }: ReviewProps) {
  if (found.length === 0) {
    return <p class="notice warn">No cards found. Make sure the corners of the cards are in view and well lit.</p>;
  }
  const tooMany = found.length - slotCount;
  return (
    <div class="stack tight">
      <p class="small">
        Check the cards. Remove any that are wrong; you can change cards after, too.
        {starterSlot !== null ? ' Tap a card to make it the starter (the cut card).' : ''}
      </p>
      <div class="scan-found">
        {found.map((card) => (
          <div key={card.id} class="scan-found-card">
            <PlayingCard card={card} size="sm" selected={card === starter}
              label={starterSlot === null ? undefined : `${cardName(card)}${card === starter ? ', the starter' : ''}: tap to ${card === starter ? 'unmark' : 'mark'} as the starter`}
              onClick={starterSlot === null ? undefined : () => onStarter(card)} />
            {starterSlot !== null ? <span class="tiny muted">{card === starter ? 'Starter' : ' '}</span> : null}
            <button type="button" class="scan-remove" aria-label={`Remove ${cardName(card)}`} onClick={() => onRemove(card)}>Remove</button>
          </div>
        ))}
      </div>
      {tooMany > 0 ? (
        <p class="notice warn">That’s {found.length} cards, but there’s room for {slotCount}. Remove {tooMany === 1 ? 'one' : tooMany}.</p>
      ) : null}
    </div>
  );
}

function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is blocked. Allow the camera for this site in your browser’s settings.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found.';
  if (name === 'NotReadableError') return 'The camera is in use by another app.';
  return `The camera didn’t start${error instanceof Error && error.message ? ` (${error.message})` : ''}.`;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
