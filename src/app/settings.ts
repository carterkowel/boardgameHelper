// App settings, remembered on this device.
import { useEffect, useState } from 'preact/hooks';
import type { BotLevel } from '../cribbage/ai/bots.ts';
import type { BoardThemeId } from '../cribbage/ui/components/boardThemes.ts';
import type { RummikubLevel } from '../rummikub/play/session.ts';
import type { TileSort } from '../rummikub/ui/components/Tiles.tsx';
import { loadJson, saveJson } from './storage.ts';

export type GameSpeed = 'slow' | 'normal' | 'fast';

export const SPEED_OPTIONS: readonly { readonly value: GameSpeed; readonly label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
];

/** How long the computer waits before each move, in milliseconds, so you can follow what it does. */
const PAUSES: Readonly<Record<GameSpeed, { readonly throw: number; readonly play: number; readonly rummikubTurn: number }>> = {
  slow: { throw: 900, play: 1900, rummikubTurn: 1800 },
  normal: { throw: 700, play: 1400, rummikubTurn: 1300 },
  fast: { throw: 400, play: 700, rummikubTurn: 600 },
};

/** The computer's pause before a move: a cribbage throw or card, or a Rummikub turn. */
export function computerPause(speed: GameSpeed, move: 'throw' | 'play' | 'rummikubTurn'): number {
  return (PAUSES[speed] ?? PAUSES.normal)[move];
}

/**
 * The two kinds of Bubby mode, to try both: everything bigger on the usual pages, or the whole game on one screen
 * (no scrolling, no tabs, only what you need).
 */
export type BubbyStyle = 'big' | 'oneScreen';

export const BUBBY_STYLES: readonly { readonly value: BubbyStyle; readonly label: string }[] = [
  { value: 'big', label: 'Bigger' },
  { value: 'oneScreen', label: 'One screen' },
];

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
  /** How quickly the computer plays, in both games. */
  readonly gameSpeed: GameSpeed;
  /**
   * Bubby mode, to make the games easy to play: bigger cards, tiles and text, only what you need on screen,
   * and no hints. You still count your own hands, on a big number pad. Turning it on also slows the computer down.
   */
  readonly bubby: boolean;
  readonly bubbyStyle: BubbyStyle;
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
  gameSpeed: 'normal',
  bubby: false,
  bubbyStyle: 'big',
};

/** Bubby mode on or off. It brings the slow computer with it, and normal speed back when it goes. */
export function bubbyPatch(on: boolean, s: Settings): Partial<Settings> {
  if (on) return { bubby: true, gameSpeed: 'slow' };
  return s.gameSpeed === 'slow' ? { bubby: false, gameSpeed: 'normal' } : { bubby: false };
}

/** Bubby mode with the whole game on one screen. */
export function isOneScreen(s: Settings): boolean {
  return s.bubby && s.bubbyStyle === 'oneScreen';
}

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
