// The Rummikub rules the helper uses, in short, with the table rules you can change. The full version is
// docs/rummikub-rules.md.
import { useSettings } from '../../../app/settings.ts';
import { parseTiles } from '../../core/tiles.ts';
import { holdBackOpponents, oneIn, tableFacts } from '../../data/stats.ts';
import { RummikubRulesControls } from '../components/RulesControls.tsx';
import { SetView } from '../components/Tiles.tsx';

const example = (text: string) => <SetView set={parseTiles(text)} size="xs" />;
/** A small chance in words: “about 1 game in 1,200”, or “no games”. */
const rarely = (p: number) => (p > 0 ? `about ${oneIn(p).replace('1 in', '1 game in')}` : 'no games');

export function RulesPage() {
  const [settings] = useSettings();
  const points = settings.rummikubMeldPoints;
  const playOn = settings.rummikubPlayAfterMeld;
  const free = settings.rummikubFreeJokers;
  const four = tableFacts(4);
  const slowKey = holdBackOpponents(4);
  const fourSlow = slowKey ? tableFacts(4, slowKey) : undefined;
  return (
    <div class="stack">
      <section class="panel stack tight">
        <h2>At a glance</h2>
        <ul class="tight-list small">
          <li>2 to 4 players, 14 tiles each. The rest stay face down as the pool.</li>
          <li>Your first play, the <strong>initial meld</strong>, is sets from your own rack worth at least <strong>{points} points</strong>.</li>
          <li>
            After that you may add to and <strong>rearrange the whole table</strong>
            {playOn ? ', on the same turn as your meld too.' : ', from your next turn on.'}
          </li>
          <li>If you can’t play, or choose not to, you draw a tile.</li>
          <li>The first player to empty their rack wins. Scoring is optional and off by default.</li>
        </ul>
      </section>

      <section class="panel stack tight">
        <h2>Your table rules</h2>
        <RummikubRulesControls />
      </section>

      <section class="panel stack tight">
        <h2>Tiles and sets</h2>
        <p class="small">Numbers 1 to 13 in four colors, two of each, and 2 jokers: 106 tiles. At the end of every turn, every tile on the table must be in a valid set:</p>
        <ul class="tight-list small">
          <li><strong>Run</strong>: 3 or more of one color in a row. {example('B4 B5 B6 B7')} 1 is low and 13 is high; 12-13-1 isn’t a run.</li>
          <li><strong>Group</strong>: 3 or 4 of one number, all different colors. {example('R7 B7 K7')}</li>
          <li>A <strong>joker</strong> stands in for any tile. {example('O10 J O12')}</li>
        </ul>
      </section>

      <section class="panel stack tight">
        <h2>The initial meld</h2>
        <ul class="tight-list small">
          <li>One or more new sets made only from your rack, adding up to at least {points}. A joker counts as the number it stands for.</li>
          <li>It must stand on its own: no table tiles in it. {example('K10 K11 K12')} is 33 points.</li>
          <li>{playOn ? 'Once it’s down you may carry on in the same turn: add tiles and rearrange the table.' : 'The meld is your whole turn: you can add to the table from your next turn.'}</li>
        </ul>
      </section>

      <section class="panel stack tight">
        <h2>Rearranging</h2>
        <p class="small">After your meld you can change any sets on the table, as long as by the end of your turn:</p>
        <ul class="tight-list small">
          <li>every tile on the table is in a valid set,</li>
          <li>you played at least one tile from your rack, and</li>
          <li>no tile went from the table to a rack.</li>
        </ul>
        <p class="small">For example, a red 5 splits red 3–7 into {example('R3 R4 R5')} and {example('R5 R6 R7')}.</p>
      </section>

      <section class="panel stack tight">
        <h2>Jokers on the table</h2>
        {free ? (
          <ul class="tight-list small">
            <li>A joker on the table is part of the table: when you rearrange you can move it into any set, as long as every set is valid at the end.</li>
            <li>So a joker that isn’t needed where it is, like the one on {example('K3 K4 K5 J')}, is free to use elsewhere.</li>
            <li>It can never go back to your rack to keep for later.</li>
          </ul>
        ) : (
          <ul class="tight-list small">
            <li>A joker on the table stays the tile it stands for. Sets with a joker can still be added to and split, as long as the joker keeps standing for the same tile.</li>
            <li>To free it, swap in that tile from your rack: on {example('K3 K4 K5 J')}, a black 6 (or a black 2) takes the joker’s place.</li>
            <li>The freed joker must go back on the table that same turn. It can never go to your rack.</li>
          </ul>
        )}
      </section>

      <section class="panel stack tight">
        <h2>The end, and optional scoring</h2>
        <ul class="tight-list small">
          <li>The first to empty their rack wins.</li>
          <li>If the pool runs out, players who can’t play pass. When everyone has passed in a row, the lowest rack total wins (a joker counts 30), then the fewest tiles.</li>
          {four?.poolOutRate !== undefined ? (
            <li>
              It can happen, but it’s rare. In simulated 4-player games where everyone played the most they could, the pool ran out in {rarely(four.poolOutRate)}
              {fourSlow?.poolOutRate !== undefined ? ` (${rarely(fourSlow.poolOutRate)} when everyone held back)` : ''}, and {rarely(four.blockedRate)} ended with
              nobody able to go out. More on the Learn page.
            </li>
          ) : null}
          <li>With scoring on, the others lose what’s left on their racks and the winner gains it all.</li>
        </ul>
      </section>

      <p class="tiny muted center">
        <a href="https://github.com/carterkowel/boardgameHelper/blob/main/docs/rummikub-rules.md" target="_blank" rel="noreferrer">The rules in full</a>
      </p>
    </div>
  );
}
