# Rummikub: the rules this helper uses

These are the rules the move finder, the computer players and the statistics all follow.
They are the standard edition with your house rules (confirmed 2026-12-06).
If anything here differs from how you play, say so and it can be changed.

At a glance:

- 2 to 4 players (you usually play with 4).
- First meld: **30 points**, from your own tiles only.
- After your first meld you may rearrange the table, **on that same turn too**.
- A joker on the table can be moved anywhere on the table, but **never back to a rack**.
- **Scoring is optional and off by default**: the first player to empty their rack wins.

---

## 1. The tiles

- 106 tiles in total.
- Numbers 1 to 13 in 4 colors (black, red, blue, orange). There are **two copies** of every tile, which makes 104 tiles.
- Plus **2 jokers**.
- Each player starts with **14 tiles** on their rack. The rest stay face down as the **pool**.

## 2. Valid sets

At the end of every turn, every tile on the table must be part of a valid set. There are two kinds:

| Set       | Rule                                                       | Example                        |
|-----------|------------------------------------------------------------|--------------------------------|
| **Group** | 3 or 4 tiles with the same number, all different colors    | 7 red, 7 blue, 7 black         |
| **Run**   | 3 or more tiles of the same color with consecutive numbers | 4 blue, 5 blue, 6 blue, 7 blue |

- 1 is always low and 13 is always high. 12-13-1 is **not** a run.
- A group can't have two tiles of the same color, so a group has at most 4 tiles.
- A run can be anywhere from 3 to 13 tiles long.
- The two identical copies of a tile can't be in the same set, but they can be in different sets.
- A joker can stand in for any tile, and a set may contain both jokers.

## 3. Your first play: the initial meld

- Your initial meld is one or more **new** sets made **only from tiles on your rack**. Together they must add up to at least **30 points**.
  Points are the numbers on the tiles. A joker counts as the number of the tile it stands in for.
- The meld must stand on its own: you can't use or move table tiles to make your 30.
- **Once your meld is down, you may carry on in the same turn**: add more tiles to the table and rearrange it, as in section 5.
- If you can't make your initial meld (or choose not to), you draw a tile.

## 4. A normal turn

On your turn you do **exactly one** of these:

- **Play**: move at least one tile from your rack onto the table.
- **Draw**: take one tile from the pool. Your turn is then over, and you can't play after drawing.

You may always draw instead of playing, even when you could play. Whether that's ever a good idea is one of the things the helper looks into.

If the pool is empty and you can't play (or choose not to), you pass.

## 5. Rearranging the table

Once you've made your initial meld, you can rearrange **any** sets on the table, not just your own.
Anything goes, as long as these are all true by the end of your turn:

- Every tile on the table is in a valid set.
- You played **at least one** tile from your rack.
- No tile went from the table to a rack.

Examples of legal moves:

- Add a tile to either end of a run, or add the 4th color to a group of 3.
- Take a tile from the end of a run (or out of a group of 4) and use it somewhere else, as long as what's left is still valid.
- Split a run in the middle. For example, add your red 5 to red 3-4-5-6-7 to make red 3-4-5 and red 5-6-7.
- Break sets apart completely and rebuild the tiles into different sets.

Official rules also have a time limit, and a penalty for a table you can't fix. The helper only ever suggests moves that end with a valid table, so these don't come up.

## 6. Jokers

- A joker from your rack is played like any other tile.
- **Jokers on the table are part of the table.** When you rearrange, you can move a joker to any other set, as long as every set is valid at the end of your turn.
  - For example, a joker left "hanging" on the end of a run that doesn't need it (black 3-4-5 and a joker) is free for you to use elsewhere.
  - Swapping in the real tile the joker stands for is one way to free it.
- A joker that comes off the table **must stay on the table**. It can't go to your rack to keep for later.
- You can't touch table jokers until you've made your initial meld (you can't touch the table at all before then).

## 7. Winning, and optional scoring

- The first player to empty their rack wins.
- **If the pool runs out**, play carries on and players who can't play pass. Once every player has passed in a row, the game ends.
  The player whose rack adds up to the **least** (a joker counts as 30) wins. If that's a tie, the one with fewer tiles wins.
- **Scoring is optional and off by default.** With it off, only the winner matters, and the strategy advice aims purely at going out first.
- With scoring on, each round is scored:
  - Every other player loses the total of the tiles left on their rack (a joker counts as 30).
  - The winner gains the sum of everyone else's losses.
  - If the pool ran out, each other player loses only the amount by which their total is more than the winner's. The winner gains the sum of those amounts.

## 8. What the helper does with these rules

**Find my move** is for a real game. It only knows what you enter.

- **Can I make my initial meld?** It looks for sets made only from your rack that add up to 30 or more. It shows the most your own sets add up to, and the melds with the fewest and the most tiles.
- **Can I play anything?** It finds the play that gets the most tiles off your rack, rearranging the whole table if that helps, or tells you to draw.
  The search is exact: if a play exists, it finds it.
- **How?** It explains the play as a few steps that change as little of the table as possible ("add your red 5 to red 2–4", "take apart these two sets, add your blue 9, and make these three"), then shows the whole table afterwards.
- **Should I play it all?** Next to that play, it shows what the best strategy below would play instead ("Or play it slow"). That is often fewer tiles, or a draw that keeps a joker back.

Games against the computer have the same hints, and the **Expert** computer plays the best strategy for the number of players.

### Should you play everything you can?

**Not always.** Each strategy below played simulated games with no scoring, against computer players that get as many tiles down as they can every turn.
It sat in every seat equally often, and every strategy goes out the moment it can.
A strategy no better than the others would win a fair share: 50% with 2 players, 33.3% with 3 and 25% with 4.

| Strategy             | What it does                                                                                           | 2 players | 3 players | 4 players |
|----------------------|--------------------------------------------------------------------------------------------------------|-----------|-----------|-----------|
| Play the most        | Every turn, gets as many tiles down as it can.                                                         | 49.9%     | 33.3%     | 24.8%     |
| Keep jokers          | Plays the most, but only lets go of a joker when that gets at least two more tiles down.               | **51.1%** | **34.3%** | 25.5%     |
| Hold back easy tiles | Keeps tiles that fit straight onto the table for later, and plays one when it would otherwise draw.    | 50.3%     | **34.8%** | **26.0%** |
| One easy tile a turn | Plays a single tile that fits straight onto the table whenever it has one; otherwise plays the most.   | *42.9%*   | *31.6%*   | **26.7%** |
| Small initial meld   | Melds with as few tiles as it can, then plays the most.                                                | 50.1%     | 34.0%     | **26.7%** |
| No rearranging       | Only puts down sets from its rack and adds tiles to the ends of sets.                                  | *1.2%*    | *1.4%*    | *0.8%*    |
| Patient              | All of the holding back at once: a small meld, then keeps its jokers and the easy tiles for later.     | **51.8%** | **36.8%** | **29.1%** |
| Slow and steady      | A small meld, then one tile a turn whenever one fits (rearranging if it must). Keeps its jokers.       | *39.3%*   | 32.4%     | **33.5%** |

**Bold**: better than playing the most by more than chance (two standard errors, about 1 percentage point). *Italic*: worse.
Each strategy played 12,000 games for each number of players (playing the most: 40,000), 372,000 games in all.

What this means:

- **With 4 players (your usual game), go slow.** Make a small initial meld. Then play one tile a turn whenever one fits, keep your jokers, and go out in one go once you can.
  That won 33.5% of games instead of 24.8%: about one game in three instead of one in four.
- **With 3 players, be patient.** Make a small meld, then keep your jokers and the tiles that fit straight onto the table, playing one when you would otherwise draw. That won 36.8% instead of 33.3%.
- **With 2 players, the edge is small.** Patient did best (51.8%), but one tile a turn is far too slow (39.3%).
- Holding back pays more the more players there are. Everything you put down is something the others can build on, and with more players, more of them use it before your next turn.
- Always rearrange: a player who only adds to the ends of sets almost never wins.
- These results are against players who play the most every turn. Against players who also hold back, the edge may be smaller.

Other facts from the same games (all on the Learn page):

- A freshly dealt rack can make its 30-point meld 49.8% of the time. By the end of round 4 (four turns each), about 70% of players have melded.
- Between players who play the most, a game lasts 31.6 rounds with 2 players, 13.5 with 3 and 7.9 with 4. No game ended with the pool empty and everyone stuck.
- Going first made no real difference with 2 or 3 players. With 4, the first player won slightly less than a fair share (24.2%).
- Being dealt jokers helps with 2 or 3 players: a player dealt both won 56.0% of 2-player games and 39.8% of 3-player games.
  With 4 players it made almost no difference (25.2% with no joker, 24.3% with one, 25.6% with both).

## 9. Assumptions still to confirm

- **Jokers on the table** can be moved freely during a rearrangement, as in section 6.
  Under the official rule, you can only free a joker by swapping in the exact tile it stands for. This is my reading of "you can get a free joker by rearranging stuff on the board".
- **Pool runs out**: the lowest rack total wins (section 7). This is the official rule.
- **Who goes first** in games against the computer is random. Officially, everyone draws a tile and the highest number goes first, which is just as random.
