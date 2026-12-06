import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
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
import { AssistIcon, BackIcon, CardsIcon, GearIcon, HomeIcon, LearnIcon, TrainIcon } from './icons.tsx';
import { href, useRoute } from './router.ts';

type TabId = 'home' | 'play' | 'assist' | 'train' | 'learn';

interface RouteDef {
  readonly title: string;
  readonly tab: TabId | null;
  readonly back?: string;
  readonly render: () => JSX.Element;
}

const ROUTES: Readonly<Record<string, RouteDef>> = {
  '/': { title: 'Cribbage Helper', tab: 'home', render: () => <HomePage /> },
  '/play': { title: 'Play the computer', tab: 'play', render: () => <PlayPage /> },
  '/assist': { title: 'Help with a real game', tab: 'assist', render: () => <AssistPage /> },
  '/assist/count': { title: 'Count a hand', tab: 'assist', back: '/assist', render: () => <CountPage /> },
  '/assist/discard': { title: 'What to throw', tab: 'assist', back: '/assist', render: () => <DiscardPage /> },
  '/assist/pegging': { title: 'Pegging helper', tab: 'assist', back: '/assist', render: () => <PeggingPage /> },
  '/assist/score': { title: 'Score tracker', tab: 'assist', back: '/assist', render: () => <TrackerPage /> },
  '/train': { title: 'Trainer', tab: 'train', render: () => <TrainerPage /> },
  '/train/count': { title: 'Count the hand', tab: 'train', back: '/train', render: () => <DrillPage kind="count" /> },
  '/train/discard': { title: 'Best throw', tab: 'train', back: '/train', render: () => <DrillPage kind="discard" /> },
  '/train/pegging': { title: 'Best pegging play', tab: 'train', back: '/train', render: () => <DrillPage kind="peg" /> },
  '/train/pegpoints': { title: 'Pegging points', tab: 'train', back: '/train', render: () => <DrillPage kind="pegPoints" /> },
  '/learn': { title: 'Strategy & statistics', tab: 'learn', render: () => <LearnPage /> },
  '/settings': { title: 'Settings', tab: null, back: '/', render: () => <SettingsPage /> },
};

const TABS: readonly { readonly id: TabId; readonly path: string; readonly label: string; readonly icon: () => JSX.Element }[] = [
  { id: 'home', path: '/', label: 'Home', icon: HomeIcon },
  { id: 'play', path: '/play', label: 'Play', icon: CardsIcon },
  { id: 'assist', path: '/assist', label: 'Assist', icon: AssistIcon },
  { id: 'train', path: '/train', label: 'Train', icon: TrainIcon },
  { id: 'learn', path: '/learn', label: 'Learn', icon: LearnIcon },
];

export function App() {
  const path = useRoute();
  const route = ROUTES[path] ?? ROUTES['/'];

  useEffect(() => {
    document.title = route === ROUTES['/'] ? 'Cribbage Helper' : `${route.title} · Cribbage Helper`;
  }, [route]);

  return (
    <div class="app">
      <header class="topbar">
        {route.back ? <a class="back" href={href(route.back)} aria-label="Back"><BackIcon /></a> : null}
        <span class="title">{route.title}</span>
        {path === '/settings' ? null : (
          <a class="icon-btn" href={href('/settings')} aria-label="Settings"><GearIcon /></a>
        )}
      </header>
      <main class="page" key={path}>
        {route.render()}
      </main>
      <nav class="tabbar" aria-label="Sections">
        {TABS.map((tab) => (
          <a key={tab.id} class={`tab${route.tab === tab.id ? ' active' : ''}`} href={href(tab.path)}
            aria-current={route.tab === tab.id ? 'page' : undefined}>
            <tab.icon />
            <span>{tab.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
