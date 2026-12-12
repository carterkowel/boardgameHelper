// @vitest-environment jsdom
// Smoke tests for the pages, and a whole game against the computer played through the UI.
import { type ComponentChildren, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, updateSettings } from '../../../app/settings.ts';
import { parseCard } from '../../core/cards.ts';
import { scoreShow } from '../../core/scoring.ts';
import { digitsOf } from '../components/controls.tsx';
import { ShowBreakdown } from '../components/ShowBreakdown.tsx';
import { AssistPage } from './AssistPage.tsx';
import { CountPage } from './CountPage.tsx';
import { DiscardPage } from './DiscardPage.tsx';
import { HomePage } from './HomePage.tsx';
import { LearnPage } from './LearnPage.tsx';
import { PeggingPage } from './PeggingPage.tsx';
import { PlayPage } from './PlayPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { TrackerPage } from './TrackerPage.tsx';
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
  return [...root.querySelectorAll('button')].find((b) => pattern.test(b.textContent ?? ''));
}

function typeInto(input: HTMLInputElement, value: string): void {
  act(() => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  localStorage.clear();
  updateSettings(DEFAULT_SETTINGS);
  vi.useFakeTimers();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.confirm = () => true;
});

afterEach(() => {
  act(() => {
    render(null, root);
  });
  root.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('pages render', () => {
  const pages: [string, () => ComponentChildren][] = [
    ['home', () => <HomePage />],
    ['assist', () => <AssistPage />],
    ['count', () => <CountPage />],
    ['discard', () => <DiscardPage />],
    ['pegging', () => <PeggingPage />],
    ['tracker', () => <TrackerPage />],
    ['trainer', () => <TrainerPage />],
    ['learn', () => <LearnPage />],
    ['settings', () => <SettingsPage />],
    ['play setup', () => <PlayPage />],
  ];
  for (const [name, page] of pages) {
    it(name, () => {
      const el = mount(page());
      expect(el.textContent?.length ?? 0).toBeGreaterThan(20);
    });
  }

  for (const kind of ['count', 'discard', 'peg', 'pegPoints'] as const) {
    it(`drill: ${kind}`, () => {
      const el = mount(<DrillPage kind={kind} />);
      tick(100);
      expect(el.textContent).not.toContain('Dealing');
      expect(el.querySelectorAll('.pcard').length).toBeGreaterThan(1);
    });
  }
});

describe('trainer', () => {
  it('grades an answer and records it', () => {
    const el = mount(<DrillPage kind="pegPoints" />);
    tick(100);
    click(buttonByText(/^7$/));
    click(buttonByText(/^Check$/));
    expect(el.querySelector('[role="status"]')?.textContent).toMatch(/Right|Not quite/);
    const saved = JSON.parse(localStorage.getItem('bgh:trainer:stats') ?? '{}');
    expect(saved.pegPoints.attempts).toBe(1);
    click(buttonByText(/^Next$/));
    expect(el.textContent).toContain('Dealing'); // the answered position is gone straight away
    tick(100);
    expect(el.querySelector('[role="status"]')).toBeNull();
  });

  it('discard drill: pick two and see the ranking', () => {
    const el = mount(<DrillPage kind="discard" />);
    tick(100);
    const cards = el.querySelectorAll('.drill-hand button.pcard');
    expect(cards).toHaveLength(6);
    click(cards[0]);
    click(cards[1]);
    click(buttonByText(/^Throw these two$/));
    expect(el.querySelector('.data-table')).not.toBeNull();
  });
});

describe('count a hand', () => {
  it('scores the entered hand and adds it to the score tracker', () => {
    // 2♠ 5♥ 8♦ 3♦ with the K♥ cut: three fifteens.
    localStorage.setItem('bgh:count:cards', JSON.stringify([4, 17, 30, 10, 49]));
    const el = mount(<CountPage />);
    expect(el.querySelector('.total-big')?.textContent).toBe('6');
    click(buttonByText(/^You$/));
    expect(el.textContent).toContain('Added 6 for You');
    expect(JSON.parse(localStorage.getItem('bgh:tracker') ?? '{}').scores).toEqual([6, 0]);

    // Coming back to the page shows the same hand, but its count can't be added a second time.
    act(() => {
      render(null, root);
    });
    act(() => {
      render(<CountPage />, root);
    });
    expect(el.textContent).toContain('Added 6 for You');
    expect(buttonByText(/^You$/)).toBeUndefined();
    expect(JSON.parse(localStorage.getItem('bgh:tracker') ?? '{}').scores).toEqual([6, 0]);
  });
});

describe('pegging helper', () => {
  it('puts a finished hand’s pegging on the score tracker only once', () => {
    // I lead A-2-3-4 of spades and they answer each with the same rank in hearts: 4 pairs and the last card, 9 for them.
    const id = (text: string) => parseCard(text).id;
    const plays = ['AS', 'AH', '2S', '2H', '3S', '3H', '4S', '4H'];
    localStorage.setItem('bgh:pegging:session', JSON.stringify({
      mine: ['AS', '2S', '3S', '4S'].map(id), starter: id('KD'), discards: [], iAmDealer: false,
      myScore: null, oppScore: null,
      actions: plays.map((text, i) => ({ t: i % 2 === 0 ? 'me' : 'opp', id: id(text) })),
    }));
    const el = mount(<PeggingPage />);
    expect(el.textContent).toContain('they pegged 9');
    click(buttonByText(/^Add to the score tracker$/));
    expect(JSON.parse(localStorage.getItem('bgh:tracker') ?? '{}').scores).toEqual([0, 9]);
    expect(el.textContent).toContain('Added to the score tracker');

    act(() => {
      render(null, root);
    });
    act(() => {
      render(<PeggingPage />, root);
    });
    expect(buttonByText(/^Add to the score tracker$/)).toBeUndefined();
    expect(el.textContent).toContain('Added to the score tracker');
    expect(JSON.parse(localStorage.getItem('bgh:tracker') ?? '{}').scores).toEqual([0, 9]);
  });
});

describe('number boxes', () => {
  it('show exactly the digits the app uses', () => {
    const input = document.createElement('input');
    input.value = '124';
    expect(digitsOf(input, 2)).toBe('12');
    expect(input.value).toBe('12');
    input.value = '1a5';
    expect(digitsOf(input, 3, 120)).toBe('15');
    expect(input.value).toBe('15');
    input.value = '125';
    expect(digitsOf(input, 3, 120)).toBe('120');
    expect(input.value).toBe('120');
  });
});

describe('the tracker', () => {
  it('adds points, undoes, and declares a winner with a skunk', () => {
    const el = mount(<TrackerPage />);
    const add12 = el.querySelector<HTMLButtonElement>('button[aria-label^="Add 12 for"]');
    for (let i = 0; i < 10; i++) click(add12);
    expect(el.textContent).toContain('needs 1');
    click(buttonByText(/Undo/));
    expect(el.textContent).toContain('needs 13');
    click(add12);
    click(add12);
    // 108 + 24 = 132, capped at 121; the opponent is still on 0.
    expect(el.textContent).toMatch(/wins with a double skunk/);
    expect(el.textContent).toContain('121');
  });
});

describe('a game against the computer', () => {
  it('plays to the end through the screen, with hints, self-counting, muggins and a take-back', () => {
    // The same deals every run. This player claims nothing, so muggins hands the computer all its points,
    // and now and then a random game ended in 4 deals, too soon for the checks below.
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    updateSettings({ botLevel: 'expert', countOwnHands: true, muggins: true, hints: true });
    const el = mount(<PlayPage />);
    click(buttonByText(/^Play against Expert/));

    let tookBack = false;
    let hints = 0;
    let mugginsSeen = false;
    let deals = 0;
    for (let step = 0; step < 2000; step++) {
      tick(1000);
      if (/You win|The computer wins/.test(el.querySelector('h1')?.textContent ?? '')) break;

      const throwBtn = buttonByText(/^(Pick 2 cards|Throw into)/);
      if (throwBtn && /The computer has thrown/.test(el.textContent ?? '')) {
        if (hints < 40) {
          click(buttonByText(/^Hint$/));
          expect(el.querySelector('.hint-box')?.textContent).toMatch(/Best: throw/);
          hints++;
        }
        const cards = el.querySelectorAll('.hand-area button.pcard');
        expect(cards).toHaveLength(6);
        click(cards[0]);
        click(cards[1]);
        click(buttonByText(/^Throw into/));
        // The starter is turned straight away, so a throw can't be taken back.
        expect(buttonByText(/Take back/)?.disabled).toBe(true);
        continue;
      }
      if (throwBtn) continue; // waiting for the computer to throw

      if (/Your turn: tap a card/.test(el.textContent ?? '')) {
        if (hints < 40 && buttonByText(/^Hint$/)) {
          click(buttonByText(/^Hint$/));
          expect(el.querySelector('.hint-box')?.textContent).toMatch(/Play /);
          hints++;
        }
        const before = el.querySelectorAll('.hand-area button.pcard').length;
        click(el.querySelector('.hand-area button.pcard:not([disabled])'));
        if (!tookBack && before > 1) {
          // Take back a pegging play: the card comes back to your hand.
          tookBack = true;
          expect(el.querySelectorAll('.hand-area button.pcard')).toHaveLength(before - 1);
          click(buttonByText(/Take back/));
          expect(el.querySelectorAll('.hand-area button.pcard')).toHaveLength(before);
        }
        continue;
      }

      const claim = el.querySelector<HTMLInputElement>('#claim');
      if (claim) {
        // Counts stand: nothing in the show can be taken back.
        expect(buttonByText(/Take back/)?.disabled).toBe(true);
        // Always claim 0: with muggins on, the computer pegs whatever we missed.
        typeInto(claim, '0');
        click(buttonByText(/^Peg it$/));
        if (/Muggins!/.test(el.textContent ?? '')) mugginsSeen = true;
        continue;
      }
      const peg = buttonByText(/^(Peg \d+|Next)$/);
      if (peg) {
        click(peg);
        continue;
      }
      const next = buttonByText(/^Next deal$/);
      if (next) {
        deals++;
        click(next);
        continue;
      }
    }

    expect(el.querySelector('h1')?.textContent).toMatch(/You win|The computer wins/);
    expect(deals).toBeGreaterThan(3);
    expect(hints).toBeGreaterThan(5);
    expect(mugginsSeen).toBe(true);
    expect(tookBack).toBe(true);
    const records = JSON.parse(localStorage.getItem('bgh:play:records') ?? '{}');
    expect(records.expert.played).toBe(1);

    // A look back over the game (worked out just after the end): every throw is judged, and your counts are checked.
    tick(100);
    const review = el.querySelector('.review')?.textContent ?? '';
    expect(review).toMatch(/Throws: the best throw \d+ of \d+ times/);
    expect(review).toMatch(/Pegging: the best card \d+ of \d+ times/);
    expect(review).toMatch(/Counting: \d+ of \d+ hands and cribs right\. The computer took the \d+ points? you missed/);
    expect(review).toMatch(/Costliest mistakes|No mistakes worth half a point/);

    // Play again starts a fresh game against the same level.
    click(buttonByText(/^Play again$/));
    tick(1000);
    expect(el.querySelectorAll('.hand-area button.pcard')).toHaveLength(6);
  }, 120_000);

  it('waits longer before the computer’s moves at a slower speed', () => {
    updateSettings({ gameSpeed: 'slow' });
    const el = mount(<PlayPage />);
    click(buttonByText(/^Play against/));
    tick(1000);
    expect(el.textContent).not.toContain('The computer has thrown');
    tick(200);
    expect(el.textContent).toContain('The computer has thrown');
  });

  it('keeps it simple in Bubby mode: no hints, hands counted for you, a short summary', () => {
    updateSettings({ bubby: true, hints: true, countOwnHands: true, muggins: true });
    const el = mount(<PlayPage />);
    expect(el.textContent).not.toContain('Count my own hands');
    expect(el.textContent).toContain('Computer speed');
    click(buttonByText(/^Play against/));
    let shows = 0;
    for (let step = 0; step < 400 && !buttonByText(/^Next deal$/); step++) {
      tick(2500);
      expect(buttonByText(/^Hint$/)).toBeUndefined();
      expect(el.querySelector('#claim')).toBeNull();
      if (buttonByText(/^(Pick 2 cards|Throw into)/) && /The computer has thrown/.test(el.textContent ?? '')) {
        const cards = el.querySelectorAll('.hand-area button.pcard');
        click(cards[0]);
        click(cards[1]);
        click(buttonByText(/^Throw into/));
      } else if (/Your turn: tap a card/.test(el.textContent ?? '')) {
        click(el.querySelector('.hand-area button.pcard:not([disabled])'));
      } else if (buttonByText(/^(Peg \d+|Next)$/)) {
        shows++;
        expect(el.querySelector('.total-big')).not.toBeNull();
        click(buttonByText(/^(Peg \d+|Next)$/));
      }
    }
    expect(shows).toBe(3);
    expect(el.textContent).toMatch(/You scored \d+\. The computer scored \d+\./);
    expect(el.querySelector('.data-table')).toBeNull();
  });
});

describe('how a hand counts', () => {
  it('lists everything that scores with the total so far, like counting out loud', () => {
    const el = mount(<ShowBreakdown score={scoreShow(['5H', '5C', '5D', 'JS'].map(parseCard), parseCard('5S'))} />);
    const rows = [...el.querySelectorAll('.count-list tr')];
    expect(rows).toHaveLength(15); // 8 fifteens, 6 pairs and his nobs
    expect(rows[0].textContent).toMatch(/^Fifteen \+2/);
    expect(rows[0].textContent).toContain('5 + 10 = 15');
    expect(rows.map((r) => r.querySelector('.cl-total')?.textContent)).toEqual(
      ['2', '4', '6', '8', '10', '12', '14', '16', '18', '20', '22', '24', '26', '28', '29'],
    );
    expect(rows[14].textContent).toMatch(/His nobs \+1.*J♠.*the Jack of the starter’s suit/);
  });
});
