// App settings, remembered on this device.
import { useEffect, useState } from 'preact/hooks';
import type { BotLevel } from '../cribbage/ai/bots.ts';
import type { BoardThemeId } from '../cribbage/ui/components/boardThemes.ts';
import type { RummikubLevel } from '../rummikub/play/session.ts';
import type { TileSort } from '../rummikub/ui/components/Tiles.tsx';
import { loadJson, saveJson } from './storage.ts';

export interface Settings {
  /** Opponents may claim points you forget to count. */
  readonly muggins: boolean;
  /** In games against the computer, you count your own hand and crib. */
  readonly countOwnHands: boolean;
  readonly botLevel: BotLevel;
  readonly boardTheme: BoardThemeId;
  readonly playerName: string;
  /** Offer hints during games against the computer. */
  readonly hints: boolean;
  /** Rummikub: players in a game against the computer (you included). */
  readonly rummikubPlayers: number;
  readonly rummikubLevel: RummikubLevel;
  /** Rummikub: keep score (losers lose what's left on their racks). Off: the first to go out wins, that's all. */
  readonly rummikubScoring: boolean;
  readonly rummikubHints: boolean;
  readonly rummikubSort: TileSort;
  /** Rummikub table rules: points the initial meld needs. */
  readonly rummikubMeldPoints: number;
  /** Rummikub: whether you may go on playing on the turn of your initial meld. */
  readonly rummikubPlayAfterMeld: boolean;
  /** Rummikub: whether jokers on the table move freely (off: only a swap frees one, the official rule). */
  readonly rummikubFreeJokers: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  muggins: false,
  countOwnHands: false,
  botLevel: 'strong',
  boardTheme: 'classic',
  playerName: 'You',
  hints: true,
  rummikubPlayers: 4,
  rummikubLevel: 'standard',
  rummikubScoring: false,
  rummikubHints: true,
  rummikubSort: 'color',
  rummikubMeldPoints: 30,
  rummikubPlayAfterMeld: true,
  rummikubFreeJokers: true,
};

const KEY = 'settings';

/** Settings saved by earlier versions that no longer exist. The API key for the old paid scanner is wiped from storage. */
const RETIRED = ['apiKey', 'visionModel'];

function load(): Settings {
  const saved = loadJson<Record<string, unknown>>(KEY, {});
  if (RETIRED.some((key) => key in saved)) {
    for (const key of RETIRED) delete saved[key];
    saveJson(KEY, saved);
  }
  return { ...DEFAULT_SETTINGS, ...(saved as Partial<Settings>) };
}

let current: Settings = load();
const listeners = new Set<(s: Settings) => void>();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  saveJson(KEY, current);
  for (const listener of listeners) listener(current);
}

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [settings, setSettings] = useState(current);
  useEffect(() => {
    listeners.add(setSettings);
    setSettings(current);
    return () => {
      listeners.delete(setSettings);
    };
  }, []);
  return [settings, updateSettings];
}

/** The Rummikub table rules chosen in the settings. */
export function rummikubRules(s: Settings): { meldPoints: number; playAfterMeld: boolean; freeJokers: boolean } {
  return { meldPoints: s.rummikubMeldPoints, playAfterMeld: s.rummikubPlayAfterMeld, freeJokers: s.rummikubFreeJokers };
}
