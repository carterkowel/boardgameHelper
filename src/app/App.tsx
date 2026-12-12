import type { JSX } from 'preact';
import { useEffect, useLayoutEffect } from 'preact/hooks';
import { AssistPage } from '../cribbage/ui/pages/AssistPage.tsx';
import { CountPage } from '../cribbage/ui/pages/CountPage.tsx';
import { DiscardPage } from '../cribbage/ui/pages/DiscardPage.tsx';
import { HomePage } from '../cribbage/ui/pages/HomePage.tsx';
import { LearnPage } from '../cribbage/ui/pages/LearnPage.tsx';
import { PeggingPage } from '../cribbage/ui/pages/PeggingPage.tsx';
import { PlayPage } from '../cribbage/ui/pages/PlayPage.tsx';
import { SettingsPage } from '../cribbage/ui/pages/SettingsPage.tsx';
import { TrackerPage } from '../cribbage/ui/pages/TrackerPage.tsx';
import { DrillPage, TrainerPage } from '../cribbage/ui/pages/TrainerPage.tsx';
import { AssistPage as RummikubAssistPage } from '../rummikub/ui/pages/AssistPage.tsx';
import { RummikubHomePage } from '../rummikub/ui/pages/HomePage.tsx';
import { LearnPage as RummikubLearnPage } from '../rummikub/ui/pages/LearnPage.tsx';
import { PlayPage as RummikubPlayPage } from '../rummikub/ui/pages/PlayPage.tsx';
import { RulesPage as RummikubRulesPage } from '../rummikub/ui/pages/RulesPage.tsx';
import { DrillPage as RummikubDrillPage, TrainerPage as RummikubTrainerPage } from '../rummikub/ui/pages/TrainerPage.tsx';
import { GamesPage } from './GamesPage.tsx';
import { AssistIcon, BackIcon, CardsIcon, GearIcon, HomeIcon, LearnIcon, TilesIcon, TrainIcon } from './icons.tsx';
import { href, useRoute } from './router.ts';
import { isOneScreen, useSettings } from './settings.ts';
import { loadJson, saveJson } from './storage.ts';

type Game = 'cribbage' | 'rummikub';
type TabId = 'home' | 'play' | 'assist' | 'train' | 'learn';

interface RouteDef {
  readonly title: string;
  /** The game the page belongs to; its tabs show at the bottom. */
  readonly game: Game | null;
  readonly tab: TabId | null;
  readonly back?: string;
  readonly render: () => JSX.Element;
}

const GAME_NAMES: Readonly<Record<Game, string>> = { cribbage: 'Cribbage', rummikub: 'Rummikub' };

const ROUTES: Readonly<Record<string, RouteDef>> = {
  '/': { title: 'Boardgame Helper', game: null, tab: null, render: () => <GamesPage /> },
  '/settings': { title: 'Settings', game: null, tab: null, back: '/', render: () => <SettingsPage /> },

  '/cribbage': { title: 'Cribbage', game: 'cribbage', tab: 'home', back: '/', render: () => <HomePage /> },
  '/play': { title: 'Play the computer', game: 'cribbage', tab: 'play', render: () => <PlayPage /> },
  '/assist': { title: 'Help with a real game', game: 'cribbage', tab: 'assist', render: () => <AssistPage /> },
  '/assist/count': { title: 'Count a hand', game: 'cribbage', tab: 'assist', back: '/assist', render: () => <CountPage /> },
  '/assist/discard': { title: 'What to throw', game: 'cribbage', tab: 'assist', back: '/assist', render: () => <DiscardPage /> },
  '/assist/pegging': { title: 'Pegging helper', game: 'cribbage', tab: 'assist', back: '/assist', render: () => <PeggingPage /> },
  '/assist/score': { title: 'Score tracker', game: 'cribbage', tab: 'assist', back: '/assist', render: () => <TrackerPage /> },
  '/train': { title: 'Trainer', game: 'cribbage', tab: 'train', render: () => <TrainerPage /> },
  '/train/count': { title: 'Count the hand', game: 'cribbage', tab: 'train', back: '/train', render: () => <DrillPage kind="count" /> },
  '/train/discard': { title: 'Best throw', game: 'cribbage', tab: 'train', back: '/train', render: () => <DrillPage kind="discard" /> },
  '/train/pegging': { title: 'Best pegging play', game: 'cribbage', tab: 'train', back: '/train', render: () => <DrillPage kind="peg" /> },
  '/train/pegpoints': { title: 'Pegging points', game: 'cribbage', tab: 'train', back: '/train', render: () => <DrillPage kind="pegPoints" /> },
  '/learn': { title: 'Strategy & statistics', game: 'cribbage', tab: 'learn', render: () => <LearnPage /> },

  '/rummikub': { title: 'Rummikub', game: 'rummikub', tab: 'home', back: '/', render: () => <RummikubHomePage /> },
  '/rummikub/play': { title: 'Play the computer', game: 'rummikub', tab: 'play', render: () => <RummikubPlayPage /> },
  '/rummikub/assist': { title: 'Find my move', game: 'rummikub', tab: 'assist', render: () => <RummikubAssistPage /> },
  '/rummikub/train': { title: 'Trainer', game: 'rummikub', tab: 'train', render: () => <RummikubTrainerPage /> },
  '/rummikub/train/meld': { title: 'Can you meld?', game: 'rummikub', tab: 'train', back: '/rummikub/train', render: () => <RummikubDrillPage kind="meld" /> },
  '/rummikub/train/most': { title: 'Play the most', game: 'rummikub', tab: 'train', back: '/rummikub/train', render: () => <RummikubDrillPage kind="most" /> },
  '/rummikub/train/slow': { title: 'Play it slow?', game: 'rummikub', tab: 'train', back: '/rummikub/train', render: () => <RummikubDrillPage kind="slow" /> },
  '/rummikub/learn': { title: 'Strategy & statistics', game: 'rummikub', tab: 'learn', render: () => <RummikubLearnPage /> },
  '/rummikub/rules': { title: 'Rules', game: 'rummikub', tab: 'home', back: '/rummikub', render: () => <RummikubRulesPage /> },
};

interface TabDef {
  readonly id: TabId;
  readonly path: string;
  readonly label: string;
  readonly icon: () => JSX.Element;
}

const TABS: Readonly<Record<Game, readonly TabDef[]>> = {
  cribbage: [
    { id: 'home', path: '/cribbage', label: 'Home', icon: HomeIcon },
    { id: 'play', path: '/play', label: 'Play', icon: CardsIcon },
    { id: 'assist', path: '/assist', label: 'Assist', icon: AssistIcon },
    { id: 'train', path: '/train', label: 'Train', icon: TrainIcon },
    { id: 'learn', path: '/learn', label: 'Learn', icon: LearnIcon },
  ],
  rummikub: [
    { id: 'home', path: '/rummikub', label: 'Home', icon: HomeIcon },
    { id: 'play', path: '/rummikub/play', label: 'Play', icon: TilesIcon },
    { id: 'assist', path: '/rummikub/assist', label: 'My move', icon: AssistIcon },
    { id: 'train', path: '/rummikub/train', label: 'Train', icon: TrainIcon },
    { id: 'learn', path: '/rummikub/learn', label: 'Learn', icon: LearnIcon },
  ],
};

const LAST_GAME_KEY = 'lastGame';

export function App() {
  const path = useRoute();
  const route = ROUTES[path] ?? ROUTES['/'];
  const [settings] = useSettings();

  // Bubby mode makes everything bigger, through the root font size and the card and tile sizes (app.css).
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('bubby', settings.bubby);
    document.documentElement.classList.toggle('bubby-one', isOneScreen(settings));
  }, [settings.bubby, settings.bubbyStyle]);
  // Pages that belong to no game (Settings) keep the tabs of the game you came from.
  const game: Game | null = route.game ?? (route === ROUTES['/'] ? null : loadJson<Game>(LAST_GAME_KEY, 'cribbage'));

  // Settings goes back to the home page of the game you came from.
  const back = path === '/settings' && game ? TABS[game][0].path : route.back;

  useEffect(() => {
    if (route.game) saveJson(LAST_GAME_KEY, route.game);
    const site = route.game ? GAME_NAMES[route.game] : 'Boardgame Helper';
    document.title = route === ROUTES['/'] || route.title === site ? site : `${route.title} · ${site}`;
  }, [route]);

  return (
    <div class="app">
      <header class="topbar">
        {back ? <a class="back" href={href(back)} aria-label="Back"><BackIcon /></a> : null}
        <span class="title">{route.title}</span>
        {path === '/settings' ? null : (
          <a class="icon-btn" href={href('/settings')} aria-label="Settings"><GearIcon /></a>
        )}
      </header>
      <main class="page" key={path}>
        {route.render()}
      </main>
      {game ? (
        <nav class="tabbar" aria-label={`${GAME_NAMES[game]} sections`}>
          {TABS[game].map((tab) => {
            const active = route.game === game && route.tab === tab.id;
            return (
              <a key={tab.id} class={`tab${active ? ' active' : ''}`} href={href(tab.path)} aria-current={active ? 'page' : undefined}>
                <tab.icon />
                <span>{tab.label}</span>
              </a>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}
