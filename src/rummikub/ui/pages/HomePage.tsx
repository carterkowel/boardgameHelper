import { useMemo } from 'preact/hooks';
import { AssistIcon, ChevronIcon, LearnIcon, RulesIcon, TilesIcon, TrainIcon } from '../../../app/icons.tsx';
import { href } from '../../../app/router.ts';
import { useSettings } from '../../../app/settings.ts';
import { HUMAN, levelInfo, loadSession, replay } from '../../play/session.ts';
import { TableSets } from '../components/Tiles.tsx';
import { parseTiles } from '../../core/tiles.ts';

const LINKS = [
  { path: '/rummikub/assist', icon: AssistIcon, title: 'Find my move', text: 'Enter or scan your rack and the table. See whether you can meld, and the play that gets the most tiles down, step by step.' },
  { path: '/rummikub/play', icon: TilesIcon, title: 'Play the computer', text: '2 to 4 players and three skill levels, with hints.' },
  { path: '/rummikub/train', icon: TrainIcon, title: 'Trainer', text: 'Can you meld? How many tiles can you get down?' },
  { path: '/rummikub/learn', icon: LearnIcon, title: 'Strategy & statistics', text: 'When to hold tiles back, what jokers are worth, and more, from simulated games.' },
  { path: '/rummikub/rules', icon: RulesIcon, title: 'Rules used', text: 'Sets, the initial meld, rearranging and jokers, and the table rules you can change.' },
];

const SAMPLE = (() => {
  const taken = new Set<ReturnType<typeof parseTiles>[number]>();
  return ['R3 R4 R5 R6', 'K9 B9 O9', 'B11 B12 J', 'O1 O2 O3'].map((text) => parseTiles(text, taken));
})();

export function RummikubHomePage() {
  const [settings] = useSettings();
  const game = useMemo(() => {
    const session = loadSession();
    if (!session) return null;
    const { state } = replay(session);
    if (state.result) return null;
    return { tiles: state.racks[HUMAN].length, players: session.config.players, level: levelInfo(session.config.level).name };
  }, []);

  return (
    <div class="stack">
      <section class="stack tight">
        <h1>Rummikub, worked out</h1>
        <p class="muted">Check your initial meld, find the play that gets the most tiles down, and learn when holding back pays.</p>
      </section>
      <div class="table rk-table" aria-hidden="true">
        <TableSets sets={SAMPLE} size="sm" />
      </div>
      {game ? (
        <a class="btn primary big block" href={href('/rummikub/play')}>
          Continue your game · {game.players} players, {game.tiles} tiles left
        </a>
      ) : null}
      <nav class="nav-list" aria-label="What would you like to do?">
        {LINKS.map((l) => (
          <a key={l.path} class="nav-item" href={href(l.path)}>
            <span class="nav-icon"><l.icon /></span>
            <span class="nav-text"><strong>{l.title}</strong><span>{l.text}</span></span>
            <span class="chev"><ChevronIcon /></span>
          </a>
        ))}
      </nav>
      <p class="tiny muted center">
        2 to 4 players. Initial meld {settings.rummikubMeldPoints} from your own tiles. Scoring optional (off by default).
      </p>
    </div>
  );
}
