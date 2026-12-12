// @vitest-environment jsdom
// Smoke tests for the Rummikub pages, a whole game against the computer played through the UI, and the
// move finder used the way you would at a real table.
import { type ComponentChildren, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/App.tsx';
import { GamesPage } from '../../../app/GamesPage.tsx';
import { DEFAULT_SETTINGS, updateSettings } from '../../../app/settings.ts';
import { loadJson } from '../../../app/storage.ts';
import { SettingsPage } from '../../../cribbage/ui/pages/SettingsPage.tsx';
import { SLOW_POSITIONS } from '../../data/slowPositions.ts';
import { AssistPage } from './AssistPage.tsx';
import { RummikubHomePage } from './HomePage.tsx';
import { LearnPage } from './LearnPage.tsx';
import { PlayPage } from './PlayPage.tsx';
import { RulesPage } from './RulesPage.tsx';
import { DrillPage, TrainerPage } from './TrainerPage.tsx';

let root: HTMLElement;

function mount(node: ComponentChildren): HTMLElement {
  root = document.createElement('div');
  document.body.appendChild(root);
  act(() => {
    render(node, root);
  });
  return root;
}

function tick(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function click(el: Element | null | undefined): void {
  if (!el) throw new Error('Nothing to click');
  act(() => {
    (el as HTMLElement).click();
  });
}

function buttonByText(pattern: RegExp): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('button')].find((b) => pattern.test(b.textContent ?? ''));
}

/** A tile button in the tile picker, if it can still be picked. */
function pick(label: string): HTMLButtonElement | undefined {
  const button = document.querySelector<HTMLButtonElement>(`.tile-picker button[aria-label="${label}"]`);
  return button && !button.disabled ? button : undefined;
}

beforeEach(() => {
  localStorage.clear();
  updateSettings(DEFAULT_SETTINGS);
  vi.useFakeTimers();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.confirm = () => true;
  window.location.hash = '';
});

afterEach(() => {
  act(() => {
    render(null, root);
  });
  root.remove();
  vi.useRealTimers();
});

describe('Rummikub pages render', () => {
  const pages: [string, () => ComponentChildren][] = [
    ['games', () => <GamesPage />],
    ['home', () => <RummikubHomePage />],
    ['play', () => <PlayPage />],
    ['assist', () => <AssistPage />],
    ['trainer', () => <TrainerPage />],
    ['learn', () => <LearnPage />],
    ['rules', () => <RulesPage />],
    ['settings', () => <SettingsPage />],
  ];
  for (const [name, page] of pages) {
    it(name, () => {
      const el = mount(page());
      expect(el.textContent?.length).toBeGreaterThan(40);
    });
  }

  it('the app shows each game’s own tabs', () => {
    window.location.hash = '#/rummikub';
    const el = mount(<App />);
    expect(el.querySelector('.topbar .title')?.textContent).toBe('Rummikub');
    expect([...el.querySelectorAll('.tab')].map((t) => t.getAttribute('href'))).toContain('#/rummikub/assist');
    act(() => {
      window.location.hash = '#/';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(el.querySelector('.topbar .title')?.textContent).toBe('Boardgame Helper');
    expect(el.querySelector('.tabbar')).toBeNull();
    act(() => {
      window.location.hash = '#/cribbage';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect([...el.querySelectorAll('.tab')].map((t) => t.getAttribute('href'))).toContain('#/assist');
  });

  it('the meld drill asks and answers', () => {
    mount(<DrillPage kind="meld" />);
    tick(50);
    click(buttonByText(/Yes, I can meld/));
    expect(root.querySelector('[role="status"]')?.textContent).toMatch(/You can|You can’t/);
    click(buttonByText(/Next rack/));
    tick(50);
    expect(buttonByText(/No, I’d draw/)).toBeTruthy();
  });

  it('the play-the-most drill sets up a table and grades an answer', () => {
    mount(<DrillPage kind="most" />);
    for (let i = 0; i < 20 && !buttonByText(/Nothing: I’d draw/); i++) tick(50);
    click(buttonByText(/Nothing: I’d draw/));
    expect(root.querySelector('[role="status"]')?.textContent).toMatch(/You can get \d+ tiles down/);
    expect(root.querySelector('.plan-steps li')).toBeTruthy();
  }, 30_000);

  it('the play-it-slow drill loads a position and grades an answer', async () => {
    mount(<DrillPage kind="slow" />);
    tick(50);
    // The positions load only when the drill opens.
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    if (SLOW_POSITIONS.length === 0) {
      expect(root.textContent).toMatch(/haven’t been generated/);
      return;
    }
    click(buttonByText(/^Play all \d+$/));
    expect(root.querySelector('[role="status"]')?.textContent).toMatch(/won more often here/);
    expect(root.textContent).toMatch(/played out [\d,]+ times each way/);
    expect(root.querySelectorAll('.plan-steps').length).toBeGreaterThanOrEqual(1);
  });
});

describe('playing the computer', () => {
  it('plays a whole game through the page, taking every hint, and keeps a running score', () => {
    updateSettings({ rummikubPlayers: 2, rummikubLevel: 'standard', rummikubScoring: true });
    mount(<PlayPage />);
    click(buttonByText(/Start a 2-player game/));
    let turns = 0;
    for (let step = 0; step < 2000 && !root.textContent?.match(/wins|You win|A tie/); step++) {
      const draw = buttonByText(/^(Draw a tile|Pass)$/);
      if (draw && !draw.disabled) {
        turns++;
        click(buttonByText(/^Hint$/));
        const select = buttonByText(/Select them/);
        if (select) {
          click(select);
          const play = buttonByText(/^Play \d+ tiles?$/);
          expect(play?.disabled).toBe(false);
          click(play);
          expect(root.querySelector('[role="alert"]')).toBeNull();
        } else {
          click(draw);
        }
      } else {
        tick(1000);
      }
    }
    expect(root.textContent).toMatch(/wins|You win|A tie/);
    expect(turns).toBeGreaterThan(3);
    const records = loadJson<Record<string, { played: number }>>('rummikub:records', {});
    expect(records['2-standard']?.played).toBe(1);
    const running = loadJson<{ games: number; totals: number[] } | null>('rummikub:running', null);
    expect(running?.games).toBe(1);
    expect(running!.totals.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
    expect(root.textContent).toMatch(/Total \(1 game\)/);
    click(buttonByText(/Play again/));
    expect(root.textContent).toMatch(/Your turn|’s turn/);
  }, 120_000);

  it('says why a play isn’t allowed', () => {
    updateSettings({ rummikubPlayers: 2 });
    mount(<PlayPage />);
    click(buttonByText(/Start a 2-player game/));
    for (let i = 0; i < 5 && buttonByText(/^Draw a tile$/)?.disabled; i++) tick(1000);
    // One tile can never be an initial meld.
    click(root.querySelector('.rrack button'));
    click(buttonByText(/^Play 1 tile$/));
    expect(root.querySelector('[role="alert"]')?.textContent).toMatch(/initial meld/);
  });

  it('keeps your rack in view, and keeps it simple in Bubby mode', () => {
    updateSettings({ rummikubPlayers: 2, rummikubHints: true, bubby: true });
    mount(<PlayPage />);
    expect(root.textContent).not.toMatch(/A Hint button/);
    expect(root.textContent).toContain('Computer speed');
    click(buttonByText(/Start a 2-player game/));
    for (let i = 0; i < 5 && buttonByText(/^Draw a tile$/)?.disabled; i++) tick(1000);
    expect(root.querySelector('.rk-dock .rrack')).not.toBeNull();
    expect(buttonByText(/^Hint$/)).toBeUndefined();
    expect(buttonByText(/^Clear$/)).toBeDefined();
  });

  it('plays on one screen in Bubby mode', () => {
    updateSettings({ rummikubPlayers: 2, bubby: true, bubbyStyle: 'oneScreen' });
    mount(<PlayPage />);
    expect(root.textContent).not.toContain('Keep score');
    click(buttonByText(/Start a 2-player game/));
    expect(document.documentElement.classList.contains('one-screen-game')).toBe(true);
    for (let i = 0; i < 5 && buttonByText(/^Draw a tile$/)?.disabled; i++) tick(1000);
    expect(root.querySelector('.rk-os-rack .rrack')).not.toBeNull();
    expect(root.textContent).toMatch(/Your first play needs 30 points from your own tiles/);
    // One tile is never an initial meld.
    click(root.querySelector('.rk-os-rack button.rtile'));
    click(buttonByText(/^Play 1$/));
    expect(root.querySelector('.rk-os-status.warn')?.textContent).toMatch(/initial meld/);
    click(buttonByText(/^Draw a tile$/));
    expect(root.textContent).toMatch(/Computer 1’s turn/);
    click(buttonByText(/^Quit$/));
    expect(document.documentElement.classList.contains('one-screen-game')).toBe(false);
  });
});

describe('Bubby mode', () => {
  it('makes the whole app bigger while it’s on', () => {
    mount(<App />);
    expect(document.documentElement.classList.contains('bubby')).toBe(false);
    act(() => updateSettings({ bubby: true }));
    expect(document.documentElement.classList.contains('bubby')).toBe(true);
    expect(document.documentElement.classList.contains('bubby-one')).toBe(false);
    act(() => updateSettings({ bubbyStyle: 'oneScreen' }));
    expect(document.documentElement.classList.contains('bubby-one')).toBe(true);
    act(() => updateSettings({ bubby: false }));
    expect(document.documentElement.classList.contains('bubby')).toBe(false);
    expect(document.documentElement.classList.contains('bubby-one')).toBe(false);
  });
});

describe('finding a move at a real table', () => {
  it('enters a rack and a set, finds the move and records it', () => {
    mount(<AssistPage />);
    click(buttonByText(/^Add tiles$/));
    click(buttonByText(/^red$/));
    for (const n of [10, 11, 12]) click(pick(`red ${n}`));
    click(buttonByText(/^blue$/));
    click(pick('blue 4'));
    click(buttonByText(/^Done$/));
    expect(root.querySelectorAll('.rrack .rtile')).toHaveLength(4);

    click(buttonByText(/^Add a set$/));
    click(buttonByText(/^blue$/));
    for (const n of [1, 2, 3]) click(pick(`blue ${n}`));
    expect(buttonByText(/Add this set/)?.disabled).toBe(false);
    click(buttonByText(/Add this set/));
    click(buttonByText(/^Done$/));
    expect(root.querySelectorAll('.set-row')).toHaveLength(1);

    click(buttonByText(/Find my move/));
    expect(root.textContent).toMatch(/Yes\. Your own sets can add up to 33 points/);
    expect(root.textContent).toMatch(/Best play: 4 tiles \(you go out!\)/);
    click(buttonByText(/I made this play/));
    expect(root.querySelectorAll('.rrack .rtile')).toHaveLength(0);
    expect(root.querySelectorAll('.set-row')).toHaveLength(2);
    expect((root.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
  });

  it('won’t take a third copy of a tile', () => {
    mount(<AssistPage />);
    click(buttonByText(/^Add tiles$/));
    click(buttonByText(/^black$/));
    click(pick('black 7'));
    click(pick('black 7'));
    expect(pick('black 7')).toBeUndefined();
  });
});
