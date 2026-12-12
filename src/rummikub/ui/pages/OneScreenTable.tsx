// Bubby mode, one screen: a Rummikub game on one screen with no scrolling and no tabs.
// Whose turn and everyone's tiles at the top, the table in the middle (shrunk to fit), your rack and two buttons at the bottom.
import { FitBox, useOneScreenGame } from '../../../app/OneScreen.tsx';
import type { GameState } from '../../core/game.ts';
import type { Tile } from '../../core/tiles.ts';
import { HUMAN } from '../../play/session.ts';
import { RackView, TableSets, type TileSort } from '../components/Tiles.tsx';

export interface RummikubOneScreenProps {
  readonly state: GameState;
  readonly names: readonly string[];
  readonly myTurn: boolean;
  readonly sort: TileSort;
  readonly selected: readonly Tile[];
  readonly onTap: (tile: Tile) => void;
  /** Why your play didn't work, if it didn't. */
  readonly problem: string | null;
  /** Before your initial meld: what the selected tiles are worth. */
  readonly selectedPoints: number | null;
  /** Tiles new on the table since your last turn. */
  readonly newTiles: ReadonlySet<Tile>;
  /** The tile you drew last turn. */
  readonly drawn: Tile | null;
  /** What happened since your last turn. */
  readonly news: readonly string[];
  readonly onDraw: () => void;
  readonly onPlay: () => void;
  readonly onQuit: () => void;
  readonly onAgain: () => void;
}

export function RummikubOneScreen(props: RummikubOneScreenProps) {
  useOneScreenGame();
  const { state, names, myTurn, selected, onQuit } = props;
  const result = state.result;
  const turnText = result ? '' : myTurn ? 'Your turn' : `${names[state.turn]}’s turn…`;
  return (
    <div class="os-game table rk-os">
      <header class="os-top">
        <button type="button" class="btn os-quit" onClick={onQuit}>{result ? 'Done' : 'Quit'}</button>
        <p class={`os-turn${myTurn ? ' mine' : ''}`}>{turnText}</p>
      </header>
      <div class="rk-os-players" role="list" aria-label="Players">
        {names.map((name, p) => (
          <div key={p} role="listitem" class={`rk-os-player${!result && state.turn === p ? ' turn' : ''}${result?.winners.includes(p) ? ' won' : ''}`}>
            <span>{name}</span>
            <strong>{state.racks[p].length}</strong>
          </div>
        ))}
      </div>
      {result ? <GameOverMain {...props} /> : (
        <>
          <FitBox class="os-main rk-os-table" min={0.4}>
            <div class="os-news" aria-live="polite">{props.news.map((t, i) => <div key={`${state.log.length}-${i}`}>{t}</div>)}</div>
            <TableSets sets={state.table} mark={props.newTiles} size="sm" empty="Nothing on the table yet." />
          </FitBox>
          <FitBox class="rk-os-rack" min={0.55}>
            <RackView tiles={state.racks[HUMAN]} sort={props.sort} selected={selected} onTap={props.onTap}
              mark={props.drawn ? new Set([props.drawn]) : undefined} />
          </FitBox>
          <Status {...props} />
        </>
      )}
      <div class="os-bottom">
        {result ? (
          <button type="button" class="btn primary big os-go" onClick={props.onAgain}>Play again</button>
        ) : (
          <div class="rk-os-buttons">
            <button type="button" class="btn big" disabled={!myTurn} onClick={props.onDraw}>{state.pool.length ? 'Draw a tile' : 'Pass'}</button>
            <button type="button" class="btn primary big" disabled={!myTurn || selected.length === 0} onClick={props.onPlay}>
              {selected.length ? `Play ${selected.length}` : 'Play'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** One line under your rack: what went wrong, or what to do. */
function Status({ state, myTurn, selected, problem, selectedPoints }: RummikubOneScreenProps) {
  const need = state.rules.meldPoints;
  let text = '';
  let warn = false;
  if (problem) {
    text = problem;
    warn = true;
  } else if (selectedPoints !== null) {
    text = selectedPoints >= need ? `${selectedPoints} points: enough to play.` : `${selectedPoints} points. Your first play needs ${need}.`;
  } else if (myTurn && !state.melded[HUMAN]) {
    text = `Your first play needs ${need} points from your own tiles.`;
  } else if (myTurn && selected.length === 0) {
    text = 'Tap tiles to play them, or draw a tile.';
  }
  return <p class={`os-prompt rk-os-status${warn ? ' warn' : ''}`} role={warn ? 'alert' : undefined}>{text}</p>;
}

function GameOverMain({ state, names }: RummikubOneScreenProps) {
  const result = state.result!;
  const youWon = result.winners.includes(HUMAN);
  const winners = result.winners.map((p) => names[p]).join(' and ');
  return (
    <FitBox class="os-main center">
      <div class="os-stack os-center">
        <h1 class="os-title">{youWon ? 'You win!' : `${winners} ${result.winners.length > 1 ? 'win' : 'wins'}.`}</h1>
        <p class="os-say">{result.reason === 'out' ? (youWon ? 'You went out first.' : `${winners} went out first.`) : 'Nobody could play: the lowest rack wins.'}</p>
        <ul class="rk-os-left">
          {names.map((name, p) => (
            <li key={p}>{name}: {state.racks[p].length} tile{state.racks[p].length === 1 ? '' : 's'} left</li>
          ))}
        </ul>
      </div>
    </FitBox>
  );
}
