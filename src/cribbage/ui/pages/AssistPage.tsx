import { BoardIcon, ChevronIcon, CountIcon, DiscardIcon, PegIcon } from '../../../app/icons.tsx';
import { href } from '../../../app/router.ts';

const TOOLS = [
  { path: '/assist/count', icon: CountIcon, title: 'Count a hand', text: 'Enter a hand or crib and the starter. See every point, or check your own count.' },
  { path: '/assist/discard', icon: DiscardIcon, title: 'What to throw', text: 'Enter your six cards. Every way to throw two, ranked, with the reasons.' },
  { path: '/assist/pegging', icon: PegIcon, title: 'Pegging helper', text: 'Keeps the count and the points, and suggests your best card each turn.' },
  { path: '/assist/score', icon: BoardIcon, title: 'Score tracker', text: 'A board on your phone, with skunk lines and each player’s chance of winning.' },
];

export function AssistPage() {
  return (
    <div class="stack">
      <p class="muted">Tools for a game with real cards. They only know what you enter, so they never see your opponent’s hand.</p>
      <nav class="nav-list">
        {TOOLS.map((t) => (
          <a key={t.path} class="nav-item" href={href(t.path)}>
            <span class="nav-icon"><t.icon /></span>
            <span class="nav-text"><strong>{t.title}</strong><span>{t.text}</span></span>
            <span class="chev"><ChevronIcon /></span>
          </a>
        ))}
      </nav>
    </div>
  );
}
