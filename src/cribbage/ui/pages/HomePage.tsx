import { useMemo } from 'preact/hooks';
import { AssistIcon, CardsIcon, ChevronIcon, LearnIcon, TrainIcon } from '../../../app/icons.tsx';
import { href } from '../../../app/router.ts';
import { useSettings } from '../../../app/settings.ts';
import { BOT_LEVELS } from '../../ai/bots.ts';
import { COMPUTER, HUMAN, loadSession, replay } from '../../play/session.ts';
import { Board } from '../components/Board.tsx';

export function HomePage() {
  const [settings] = useSettings();
  const game = useMemo(() => {
    const session = loadSession();
    if (!session) return null;
    const { state } = replay(session);
    if (state.phase === 'gameOver') return null;
    return { state, level: BOT_LEVELS.find((l) => l.level === session.config.level)?.name ?? '' };
  }, []);

  return (
    <div class="stack">
      <section class="stack tight">
        <h1>Cribbage, in your pocket</h1>
        <p class="muted">Play the computer, practice the tricky decisions, or get help with a real game at the table.</p>
      </section>
      <Board theme={settings.boardTheme} scores={game ? [game.state.scores[HUMAN], game.state.scores[COMPUTER]] : [87, 104]}
        backPegs={game ? [game.state.backPegs[HUMAN], game.state.backPegs[COMPUTER]] : [79, 96]}
        names={[settings.playerName || 'You', game ? `Computer (${game.level})` : 'Opponent']} legend={!!game} />
      {game ? (
        <a class="btn primary big block" href={href('/play')}>
          Continue your game · {game.state.scores[HUMAN]}–{game.state.scores[COMPUTER]}
        </a>
      ) : null}
      <nav class="nav-list" aria-label="What would you like to do?">
        <a class="nav-item" href={href('/play')}>
          <span class="nav-icon"><CardsIcon /></span>
          <span class="nav-text"><strong>Play the computer</strong><span>Four skill levels and five boards to play on.</span></span>
          <span class="chev"><ChevronIcon /></span>
        </a>
        <a class="nav-item" href={href('/assist')}>
          <span class="nav-icon"><AssistIcon /></span>
          <span class="nav-text"><strong>Help with a real game</strong><span>Count a hand, choose what to throw, peg, keep score.</span></span>
          <span class="chev"><ChevronIcon /></span>
        </a>
        <a class="nav-item" href={href('/train')}>
          <span class="nav-icon"><TrainIcon /></span>
          <span class="nav-text"><strong>Trainer</strong><span>Quick challenges with instant feedback.</span></span>
          <span class="chev"><ChevronIcon /></span>
        </a>
        <a class="nav-item" href={href('/learn')}>
          <span class="nav-icon"><LearnIcon /></span>
          <span class="nav-text"><strong>Strategy &amp; statistics</strong><span>What a million simulated deals say about good play.</span></span>
          <span class="chev"><ChevronIcon /></span>
        </a>
      </nav>
      <p class="tiny muted center">
        Two-player cribbage to 121, with skunks. Muggins is optional (Settings).{' '}
        <a href="https://github.com/carterkowel/boardgameHelper/blob/main/docs/cribbage-rules.md" target="_blank" rel="noreferrer">Rules used</a>
      </p>
    </div>
  );
}
