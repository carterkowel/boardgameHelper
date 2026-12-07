// "Scan": take a photo of your rack or of the table, and the app reads the tiles right on the phone (nothing is
// uploaded). Then you check what it read before it's used: tiles it wasn't sure of are marked, and any tile can be
// tapped to change it. On the table, each set has to be a valid run or group.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CameraIcon } from '../../../app/icons.tsx';
import { Sheet } from '../../../cribbage/ui/components/controls.tsx';
import { type TableSet, displayOrder, isValidSet } from '../../core/sets.ts';
import { JOKER_INDEX, JOKERS, TILES, type Tile, tileName } from '../../core/tiles.ts';
import { type ScannerStatus, type TileScanner, getTileScanner, scanPhoto, whenReady } from '../../vision/scanner.ts';
import { type TileRead, chanceOf, kindsByChance, readRack, readTable, readerSquare, readingOrder, tilesFor } from '../../vision/tiles.ts';
import { TilePicker } from './TilePicker.tsx';
import { TileView } from './Tiles.tsx';

/** Where the tile models come from and their licence. */
const MODEL_NOTICE = 'https://github.com/carterkowel/boardgameHelper/blob/main/src/rummikub/vision/model/NOTICE.md';
/** The first-time download, compressed, as GitHub Pages sends it (measured): the models, 2.8 MB, and the runtime. */
const DOWNLOAD_SIZE = '7–10 MB';

export type ScanProps =
  | { readonly mode: 'rack'; readonly rack: readonly Tile[]; readonly table: readonly TableSet[]; readonly onUse: (rack: readonly Tile[]) => void }
  | { readonly mode: 'table'; readonly rack: readonly Tile[]; readonly table: readonly TableSet[]; readonly onUse: (table: readonly TableSet[]) => void };

export function ScanTilesButton(props: ScanProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class="btn small" aria-label={props.mode === 'rack' ? 'Scan your rack' : 'Scan the table'} onClick={() => setOpen(true)}>
        <CameraIcon /> Scan
      </button>
      {open ? <ScanSheet {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** One tile in the check: what was read, and what it is now. */
interface Item {
  readonly key: number;
  /** What the reader saw; null for a tile added by hand. */
  readonly read: TileRead | null;
  /** 0-51, or JOKER_INDEX. */
  readonly kind: number;
  /** Marked for checking: read with a low chance, or changed by the rules. */
  readonly check: boolean;
  /** Changed from its likeliest reading by the rules. */
  readonly changed: boolean;
}

interface Photo {
  readonly image: ImageBitmap;
  /** A smaller copy to show (made from the bitmap, so it's the right way up everywhere); null if it couldn't be made. */
  readonly url: string | null;
  readonly width: number;
  readonly height: number;
  readonly ms: number;
  /** How many tiles the scan found. */
  readonly found: number;
}

type Step =
  | { readonly step: 'choose' }
  | { readonly step: 'reading'; readonly stage: 'waiting' | 'finding' | 'reading' }
  | { readonly step: 'check' };

/** A tile to show for a kind. */
const shown = (kind: number): Tile => (kind === JOKER_INDEX ? JOKERS[0] : TILES[kind * 2]);
const kindOfTile = (tile: Tile): number => (tile.joker ? JOKER_INDEX : tile.kind);
const percent = (p: number) => `${Math.round(p * 100)}%`;

let nextKey = 1;

function ScanSheet(props: ScanProps & { readonly onClose: () => void }) {
  const { mode, rack, table, onClose } = props;
  const [scanner, setScanner] = useState<TileScanner>(getTileScanner);
  const status = useScannerStatus(scanner);
  const [step, setStep] = useState<Step>({ step: 'choose' });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [sets, setSets] = useState<readonly (readonly Item[])[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  /** The set a missed tile is being added to. */
  const [adding, setAdding] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const takeInput = useRef<HTMLInputElement>(null);
  const chooseInput = useRef<HTMLInputElement>(null);
  const photoRef = useRef<Photo | null>(null);

  // The tiles not being scanned: the scan can't use their copies.
  const other = useMemo(() => (mode === 'rack' ? table.flat() : rack), [mode, rack, table]);

  // Free the photo when the sheet closes.
  useEffect(() => () => release(photoRef.current), []);

  const readPhoto = async (file: File) => {
    setProblem(null);
    setSelected(null);
    setAdding(null);
    setStep({ step: 'reading', stage: 'waiting' });
    let image: ImageBitmap | null = null;
    try {
      image = await createImageBitmap(file, { imageOrientation: 'from-image' });
      await whenReady(scanner);
      const scan = await scanPhoto(scanner, image, (stage) => setStep({ step: 'reading', stage }));
      const taken = other.map(kindOfTile);
      let next: Item[][];
      if (mode === 'rack') {
        const reads = readingOrder(scan.reads.map((r) => r.box)).map((i) => scan.reads[i]);
        const tiles = readRack(reads, taken);
        next = [tiles.map((t, i) => ({ key: nextKey++, read: reads[i], kind: t.kind, check: !t.sure, changed: t.changed }))];
      } else {
        const readOf = new Map(scan.reads.map((r) => [r.box, r]));
        next = readTable(scan.reads, taken).map((set) => set.tiles.map((t) => ({
          key: nextKey++, read: readOf.get(t.box) ?? null, kind: t.kind, check: !t.sure, changed: t.changed,
        })));
      }
      const shownPhoto: Photo = {
        image, url: await displayCopy(image), width: image.width, height: image.height, ms: scan.ms, found: scan.reads.length,
      };
      release(photoRef.current);
      photoRef.current = shownPhoto;
      setPhoto(shownPhoto);
      setSets(next);
      setStep({ step: 'check' });
    } catch (error) {
      image?.close();
      setProblem(`Couldn’t read the photo: ${error instanceof Error ? error.message : String(error)}`);
      setStep({ step: photoRef.current ? 'check' : 'choose' });
    }
  };

  // ---- changes during the check ----
  const edit = (change: (sets: (readonly Item[])[]) => (readonly Item[])[]) => {
    setSets((current) => {
      const next = change(current.slice());
      return mode === 'rack' ? next : next.filter((set) => set.length > 0);
    });
    setProblem(null);
  };
  const change = (key: number, kind: number) =>
    edit((all) => all.map((set) => set.map((it) => (it.key === key ? { ...it, kind, check: false, changed: false } : it))));
  const confirm = (key: number) => edit((all) => all.map((set) => set.map((it) => (it.key === key ? { ...it, check: false } : it))));
  const remove = (key: number) => {
    edit((all) => all.map((set) => set.filter((it) => it.key !== key)));
    setSelected(null);
  };
  const split = (key: number) => edit((all) => all.flatMap((set) => {
    const at = set.findIndex((it) => it.key === key);
    return at > 0 ? [set.slice(0, at), set.slice(at)] : [set];
  }));
  const removeSet = (index: number) => {
    edit((all) => all.filter((_, i) => i !== index));
    setSelected(null);
  };
  const addTo = (index: number, kind: number) =>
    edit((all) => all.map((set, i) => (i === index ? [...set, { key: nextKey++, read: null, kind, check: false, changed: false }] : set)));

  // ---- what the check adds up to ----
  const checked = useMemo(() => {
    const flat = sets.flat();
    const tiles = tilesFor(flat.map((it) => it.kind), other);
    let next = 0;
    const bySet = sets.map((set) => set.map(() => tiles[next++]));
    const tooMany = new Set(flat.filter((_, i) => tiles[i] === null).map((it) => it.key));
    const valid = bySet.map((set) => mode === 'rack' || (set.every((t) => t !== null) && isValidSet(set as Tile[])));
    return { bySet, tooMany, valid, count: flat.length, toCheck: flat.filter((it) => it.check).length };
  }, [sets, other, mode]);
  const allValid = checked.valid.every(Boolean) && checked.tooMany.size === 0;

  const use = (how: 'replace' | 'add') => {
    const current = mode === 'rack' ? rack : table.flat();
    const tiles = tilesFor(sets.flat().map((it) => it.kind), how === 'add' ? [...other, ...current] : other);
    if (tiles.some((t) => t === null)) {
      setProblem(`Some of these are already ${mode === 'rack' ? 'on your rack' : 'on the table'} twice (there are only two of each tile), so they can’t be added. Replace ${mode === 'rack' ? 'your rack' : 'the table'} instead, or remove them here.`);
      return;
    }
    let next = 0;
    const bySet = sets.map((set) => set.map(() => tiles[next++] as Tile));
    if (how === 'add' && mode === 'table') {
      // A set in both photos of a big table would go down twice.
      const key = (set: readonly Tile[]) => set.map(kindOfTile).sort((a, b) => a - b).join(',');
      const there = new Set(table.map(key));
      const twice = bySet.filter((set) => there.has(key(set))).length;
      if (twice > 0 && !window.confirm(`${twice === 1 ? 'One of these sets is' : `${twice} of these sets are`} already on the table, maybe from your last photo. Add ${twice === 1 ? 'it' : 'them'} again anyway?`)) return;
    }
    if (props.mode === 'rack') props.onUse(how === 'add' ? [...rack, ...bySet[0]] : bySet[0]);
    else props.onUse([...(how === 'add' ? table : []), ...bySet.map((set) => displayOrder(set))]);
    onClose();
  };

  const where = mode === 'rack' ? 'your rack' : 'the table';
  const current = mode === 'rack' ? rack.length : table.length;
  const item = selected === null ? null : sets.flat().find((it) => it.key === selected) ?? null;
  const itemSet = item ? sets.findIndex((set) => set.includes(item)) : -1;
  const reading = step.step === 'reading';

  return (
    <Sheet title={mode === 'rack' ? 'Scan your rack' : 'Scan the table'} onClose={onClose}>
      <div class="stack">
        {status.step === 'loading' ? <LoadingNote fraction={status.fraction} /> : null}
        {status.step === 'failed' ? (
          <div class="notice bad stack tight">
            <span>The tile reader didn’t load: {status.message}</span>
            <button type="button" class="btn small" onClick={() => setScanner(getTileScanner())}>Try again</button>
          </div>
        ) : null}

        {step.step === 'choose' ? (
          <p class="small" style={{ margin: 0 }}>
            {mode === 'rack'
              ? 'Take a photo of your rack from the front, close enough that the tiles fill most of the picture.'
              : 'Take a photo of the table from above, with every set in the picture. Closer is better: take two photos of a big table, one half at a time, and add the second.'}
            {' '}Good light helps; avoid glare on the tiles.
          </p>
        ) : null}
        {reading ? (
          <p class="small" role="status" style={{ margin: 0 }}>
            {step.stage === 'waiting' ? (status.step === 'ready' ? 'Opening the photo…' : 'Getting the tile reader ready…')
              : step.stage === 'finding' ? 'Finding the tiles…' : 'Reading the tiles…'}
          </p>
        ) : null}
        {problem ? <p class="notice bad small" role="alert">{problem}</p> : null}

        {step.step === 'check' && photo ? (
          <>
            {photo.url ? <PhotoView photo={photo} items={sets.flat()} selected={selected} trouble={checked.tooMany} onSelect={setSelected} /> : null}
            <p class="small" style={{ margin: 0 }}>
              {photo.found === 0 ? 'No tiles found. Try again closer, in better light, with the tiles flat and in focus.'
                : checked.count === 0 ? 'No tiles left.'
                : <>Found {checked.count} tile{checked.count === 1 ? '' : 's'}{checked.toCheck ? <>; <strong>check the {checked.toCheck} marked ?</strong></> : null}. Tap a tile to change it.</>}
            </p>
            {mode === 'rack' ? (
              <div class="scan-set" role="group" aria-label="Tiles read from the photo">
                {(sets[0] ?? []).map((it) => (
                  <ScanTile key={it.key} item={it} selected={it.key === selected} trouble={checked.tooMany.has(it.key)}
                    onClick={() => { setSelected(it.key === selected ? null : it.key); setAdding(null); }} />
                ))}
              </div>
            ) : (
              <div class="stack tight">
                {sets.map((set, i) => (
                  <div key={set[0]?.key ?? i} class="scan-set-row">
                    <div class="scan-set" role="group" aria-label={`Set ${i + 1}${checked.valid[i] ? '' : ', not a valid set'}`}>
                      {set.map((it) => (
                        <ScanTile key={it.key} item={it} selected={it.key === selected} trouble={checked.tooMany.has(it.key)}
                          onClick={() => { setSelected(it.key === selected ? null : it.key); setAdding(null); }} />
                      ))}
                    </div>
                    <span class={`tiny ${checked.valid[i] ? 'muted' : 'scan-bad'}`}>{checked.valid[i] ? '✓' : '✗ not a valid set'}</span>
                  </div>
                ))}
              </div>
            )}

            {item ? (
              <FixTile key={item.key} item={item} photo={photo} trouble={checked.tooMany.has(item.key)}
                canSplit={mode === 'table' && sets[itemSet]?.[0] !== item}
                onChange={(kind) => change(item.key, kind)} onConfirm={() => { confirm(item.key); setSelected(null); }}
                onRemove={() => remove(item.key)} onSplit={() => split(item.key)}
                onAddToSet={mode === 'table' ? () => { setAdding(itemSet); setSelected(null); } : undefined}
                onRemoveSet={mode === 'table' ? () => removeSet(itemSet) : undefined}
                onClose={() => setSelected(null)} />
            ) : null}
            {adding !== null ? (
              <div class="panel stack tight">
                <p class="small" style={{ margin: 0 }}>
                  {mode === 'rack' ? 'Tap the tiles it missed.' : `Tap the tiles missing from set ${adding + 1}.`}
                </p>
                <TilePicker used={new Set()} label="Add a tile" onPick={(tile) => addTo(adding, kindOfTile(tile))} />
                <button type="button" class="btn small primary" onClick={() => setAdding(null)}>Done</button>
              </div>
            ) : null}
            {mode === 'rack' && adding === null && !item ? (
              <button type="button" class="btn small" onClick={() => setAdding(0)}>Add a tile it missed</button>
            ) : null}
            {mode === 'table' && checked.count > 0 && !allValid ? (
              <p class="notice warn small" style={{ margin: 0 }}>
                {checked.tooMany.size > 0 ? 'There are only two of each tile (and two jokers), and some are read too often: change the ones marked in red. ' : ''}
                {checked.valid.some((v) => !v) ? 'Fix the sets marked ✗: tap a tile to change it, remove a tile that isn’t one, add one it missed, or start a new set where two sets touch.' : ''}
              </p>
            ) : null}
            {mode === 'rack' && checked.tooMany.size > 0 ? (
              <p class="notice warn small" style={{ margin: 0 }}>There are only two of each tile (and two jokers), counting the table: change the ones marked in red.</p>
            ) : null}

            {checked.count > 0 ? (
              current > 0 ? (
                <div class="row nowrap">
                  <button type="button" class="btn primary grow" disabled={!allValid} onClick={() => use('replace')}>Replace {where}</button>
                  <button type="button" class="btn grow" disabled={!allValid} onClick={() => use('add')}>Add to {where}</button>
                </div>
              ) : (
                <button type="button" class="btn primary" disabled={!allValid} onClick={() => use('replace')}>
                  {mode === 'rack' ? 'Use these tiles' : 'Put these sets on the table'}
                </button>
              )
            ) : null}
          </>
        ) : null}

        <div class="row nowrap">
          <button type="button" class={`btn grow${step.step === 'check' ? '' : ' primary'}`} disabled={reading || status.step === 'failed'}
            onClick={() => takeInput.current?.click()}>
            {step.step === 'check' ? 'Take another' : 'Take a photo'}
          </button>
          <button type="button" class="btn grow" disabled={reading || status.step === 'failed'} onClick={() => chooseInput.current?.click()}>
            Choose a photo
          </button>
        </div>
        <input ref={takeInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e, readPhoto)} />
        <input ref={chooseInput} type="file" accept="image/*" hidden onChange={(e) => pick(e, readPhoto)} />

        <p class="tiny muted">
          Reads the tiles on this device: nothing is uploaded.
          {status.step === 'ready' ? ` Using the ${status.backend === 'webgpu' ? 'graphics chip' : 'processor'}${photo ? `; that photo took ${(photo.ms / 1000).toFixed(1)} s` : ''}.` : ''}
          {' '}<a href={MODEL_NOTICE} target="_blank" rel="noreferrer">About the tile models</a> (AGPL-3.0).
        </p>
      </div>
    </Sheet>
  );
}

function pick(event: Event, read: (file: File) => Promise<void>): void {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) void read(file);
}

function release(photo: Photo | null): void {
  if (!photo) return;
  if (photo.url) URL.revokeObjectURL(photo.url);
  photo.image.close();
}

/** A copy of the photo to show, at most 1600 pixels across. */
async function displayCopy(image: ImageBitmap): Promise<string | null> {
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return blob ? URL.createObjectURL(blob) : null;
}

function useScannerStatus(scanner: TileScanner): ScannerStatus {
  const [status, setStatus] = useState(scanner.status);
  useEffect(() => {
    setStatus(scanner.status);
    return scanner.subscribe(setStatus);
  }, [scanner]);
  return status;
}

function LoadingNote({ fraction }: { readonly fraction: number }) {
  const value = Math.round(fraction * 100);
  return (
    <div class="stack tight">
      <div class="progress" role="progressbar" aria-label="Downloading the tile reader" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <span style={{ width: `${value}%` }} />
      </div>
      <p class="tiny muted">
        {value < 100 ? `Downloading the tile reader: ${value}%. ` : 'Starting the tile reader… '}
        The first time is a {DOWNLOAD_SIZE} download (about 3 MB if you’ve used the card scanner); after that it’s saved on this device.
      </p>
    </div>
  );
}

/** The photo, with a box around each tile found: green when sure, yellow to check, red when there are too many of it. */
function PhotoView({ photo, items, selected, trouble, onSelect }: {
  readonly photo: Photo; readonly items: readonly Item[]; readonly selected: number | null; readonly trouble: ReadonlySet<number>;
  readonly onSelect: (key: number | null) => void;
}) {
  const line = Math.max(photo.width, photo.height) / 300;
  return (
    <svg class="scan-photo" viewBox={`0 0 ${photo.width} ${photo.height}`} role="img" aria-label="Your photo, with the tiles found">
      <image href={photo.url ?? ''} x={0} y={0} width={photo.width} height={photo.height} />
      {items.flatMap((it) => {
        if (!it.read) return [];
        const b = it.read.box;
        const colour = it.key === selected ? '#4da3ff' : trouble.has(it.key) ? '#ff5a4e' : it.check ? '#ffd54a' : '#4cd18a';
        return [(
          <rect key={it.key} x={b.x1} y={b.y1} width={b.x2 - b.x1} height={b.y2 - b.y1} rx={line * 2} fill="transparent" stroke={colour}
            stroke-width={it.key === selected ? line * 2.5 : line} style={{ cursor: 'pointer' }}
            onClick={() => onSelect(it.key === selected ? null : it.key)} />
        )];
      })}
    </svg>
  );
}

function ScanTile({ item, selected, trouble, onClick }: {
  readonly item: Item; readonly selected: boolean; readonly trouble: boolean; readonly onClick: () => void;
}) {
  const tile = shown(item.kind);
  const note = trouble ? ', too many of this tile' : item.check ? ', check this one' : '';
  return (
    <span class={`scan-tile${item.check ? ' check' : ''}${trouble ? ' trouble' : ''}`}>
      <TileView tile={tile} size="sm" selected={selected} onClick={onClick} label={`${tileName(tile)}${note}`} />
    </span>
  );
}

/** The tile as photographed, cut from the full-size photo. */
function TileCrop({ image, read }: { readonly image: ImageBitmap; readonly read: TileRead }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const square = readerSquare(read.box);
    const side = square.side * 1.25;
    const x = square.x - (side - square.side) / 2;
    const y = square.y - (side - square.side) / 2;
    ctx.fillStyle = '#777';
    ctx.fillRect(0, 0, 120, 120);
    ctx.drawImage(image, x, y, side, side, 0, 0, 120, 120);
  }, [image, read]);
  return <canvas ref={canvas} class="scan-crop" width={120} height={120} aria-hidden="true" />;
}

interface FixTileProps {
  readonly item: Item;
  readonly photo: Photo;
  readonly trouble: boolean;
  readonly canSplit: boolean;
  readonly onChange: (kind: number) => void;
  readonly onConfirm: () => void;
  readonly onRemove: () => void;
  readonly onSplit: () => void;
  readonly onAddToSet?: () => void;
  readonly onRemoveSet?: () => void;
  readonly onClose: () => void;
}

/** Change one tile: the reader's next guesses first, then any tile. */
function FixTile({ item, photo, trouble, canSplit, onChange, onConfirm, onRemove, onSplit, onAddToSet, onRemoveSet, onClose }: FixTileProps) {
  const tile = shown(item.kind);
  const guesses = item.read ? kindsByChance(item.read).filter((g) => g.kind !== item.kind && g.chance >= 0.01).slice(0, 4) : [];
  const chance = item.read ? chanceOf(item.read, item.kind) : null;
  return (
    <div class="panel stack tight scan-fix">
      <div class="row nowrap" style={{ alignItems: 'flex-start' }}>
        {item.read ? <TileCrop image={photo.image} read={item.read} /> : null}
        <div class="stack tight">
          <p class="small" style={{ margin: 0 }}>
            {item.read ? 'Read as ' : 'Added by hand: '}<strong>{tileName(tile)}</strong>
            {item.changed ? ' (changed so the set is valid)' : chance !== null ? `, ${percent(chance)} sure` : ''}.
            {trouble ? ' That’s one too many of this tile.' : ''}
          </p>
          {guesses.length ? (
            <div class="stack tight">
              <span class="tiny muted">Or is it:</span>
              <div class="row">
                {guesses.map((g) => <TileView key={g.kind} tile={shown(g.kind)} size="md" onClick={() => onChange(g.kind)} label={`Change to ${tileName(shown(g.kind))}`} />)}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <TilePicker used={new Set()} label="Change it to" onPick={(t) => onChange(kindOfTile(t))} />
      <div class="row">
        {item.check ? <button type="button" class="btn small primary" onClick={onConfirm}>It’s right</button> : null}
        <button type="button" class="btn small danger" onClick={onRemove}>Not a tile: remove</button>
        {canSplit ? <button type="button" class="btn small" onClick={onSplit}>Start a new set here</button> : null}
        {onAddToSet ? <button type="button" class="btn small" onClick={onAddToSet}>Add a missing tile</button> : null}
        {onRemoveSet ? <button type="button" class="btn small danger" onClick={onRemoveSet}>Remove the set</button> : null}
        <button type="button" class="btn small" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
