// The front page: pick a game.
import { CardsIcon, ChevronIcon, TilesIcon } from './icons.tsx';
import { href } from './router.ts';

const GAMES = [
  {
    path: '/cribbage',
    icon: CardsIcon,
    title: 'Cribbage',
    text: 'Play the computer, count a hand, choose what to throw, peg, keep score, and scan cards with the camera.',
  },
  {
    path: '/rummikub',
    icon: TilesIcon,
    title: 'Rummikub',
    text: 'See whether you can make your initial meld, find the play that gets the most tiles down, and play the computer.',
  },
];

export function GamesPage() {
  return (
    <div class="stack">
      <section class="stack tight">
        <h1>Boardgame Helper</h1>
        <p class="muted">Help with real games at the table, and practice against the computer.</p>
      </section>
      <nav class="nav-list" aria-label="Games">
        {GAMES.map((g) => (
          <a key={g.path} class="nav-item" href={href(g.path)}>
            <span class="nav-icon"><g.icon /></span>
            <span class="nav-text"><strong>{g.title}</strong><span>{g.text}</span></span>
            <span class="chev"><ChevronIcon /></span>
          </a>
        ))}
      </nav>
      <p class="tiny muted center">Everything runs on your device. Nothing you enter leaves it.</p>
    </div>
  );
}
