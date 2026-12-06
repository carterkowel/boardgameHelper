// App settings, remembered on this device.
import { useEffect, useState } from 'preact/hooks';
import type { BotLevel } from '../cribbage/ai/bots.ts';
import type { BoardThemeId } from '../cribbage/ui/components/boardThemes.ts';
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
  /** Anthropic API key for scanning cards with the camera. Stays on this device. */
  readonly apiKey: string;
  readonly visionModel: string;
}

export const DEFAULT_SETTINGS: Settings = {
  muggins: false,
  countOwnHands: false,
  botLevel: 'strong',
  boardTheme: 'classic',
  playerName: 'You',
  hints: true,
  apiKey: '',
  visionModel: 'claude-opus-5-5',
};

const KEY = 'settings';
let current: Settings = { ...DEFAULT_SETTINGS, ...loadJson<Partial<Settings>>(KEY, {}) };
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
