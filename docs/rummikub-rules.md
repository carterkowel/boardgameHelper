# Rummikub: the rules this helper uses

These are the rules the move finder, the computer players and the statistics all follow.
They are the standard edition with your house rules (confirmed 2026-12-06).
Three of them can be changed on the Rules page or in Settings (section 9).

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
| Patient, then race   | Patient until another player is down to 2 tiles or fewer, then plays the most every turn.              | **51.3%** | **36.1%** | **27.8%** |
| Slow, then race      | Slow and steady until another player is down to 2 tiles or fewer, then plays the most every turn.      | *43.8%*   | 32.4%     | **29.5%** |

**Bold**: better than playing the most by more than chance (two standard errors, about 1 percentage point). *Italic*: worse.
Each strategy played 12,000 games for each number of players (playing the most: 40,000), 480,000 games in all.

What this means:

- **With 4 players (your usual game), go slow.** Make a small initial meld. Then play one tile a turn whenever one fits, keep your jokers, and go out in one go once you can.
  That won 33.5% of games instead of 24.8%: about one game in three instead of one in four.
- **With 3 players, be patient.** Make a small meld, then keep your jokers and the tiles that fit straight onto the table, playing one when you would otherwise draw. That won 36.8% instead of 33.3%.
- **With 2 players, the edge is small.** Patient did best (51.8%), but one tile a turn is far too slow (39.3%).
- Holding back pays more the more players there are. Everything you put down is something the others can build on, and with more players, more of them use it before your next turn.
- Always rearrange: a player who only adds to the ends of sets almost never wins.

### Should you race at the end?

**No.** "Then race" means holding back until any other player is down to their last 2 tiles, then playing the most you can every turn, to try to get out first.
It never beat holding back all game: with 4 players it won less (27.8% against 29.1% for patient, 29.5% against 33.5% for slow and steady), and with 2 or 3 it made no real difference.
The one exception doesn't count: with 2 players, racing rescued slow and steady (43.8% instead of 39.3%), but patient without racing still won more.
In a separate test (4,000 games each) the switch came sooner, at 3, 4, 5 or 6 tiles left. With 4 players, the sooner the switch, the worse: slow and steady fell from 33.4% to 29.3% (at 2 tiles) and 25.9% (at 6).
With 2 or 3 players it made little difference either way.
A likely reason: whatever you put down gives the player who is nearly out more sets to finish on, and you rarely get all the way out before them anyway.

### What if the others hold back too?

The results above are against players who play the most every turn. These are against players who play the strategy that beat them: patient with 2 or 3 players, slow and steady with 4.
Each strategy played 9,000 games (the same strategy as its opponents: 24,000).

| Strategy             | 2 players, against patient | 3 players, against patient | 4 players, against slow and steady |
|----------------------|----------------------------|----------------------------|------------------------------------|
| Play the most        | 48.8%                      | 31.0%                      | 25.1%                              |
| Keep jokers          | 48.2%                      | 30.8%                      | 24.9%                              |
| Hold back easy tiles | 49.3%                      | 32.1%                      | 25.5%                              |
| One easy tile a turn | *41.0%*                    | *29.3%*                    | *23.8%*                            |
| Small initial meld   | 48.9%                      | 31.6%                      | 25.3%                              |
| No rearranging       | *0.9%*                     | *1.2%*                     | *0.3%*                             |
| Patient              | **50.1%**                  | **33.3%**                  | **26.6%**                          |
| Slow and steady      | *37.8%*                    | *28.6%*                    | 24.9%                              |
| Patient, then race   | 49.9%                      | 32.3%                      | **27.3%**                          |
| Slow, then race      | *40.9%*                    | *28.5%*                    | 24.0%                              |

**Bold** and *italic* compare with playing the most, against the same opponents, as above.

- **Against patient players (2 or 3 players), patient is still the best answer.** Nothing beat it, and playing the most won less than a fair share (48.8% and 31.0%).
- **Against slow-and-steady players (4 players), the edge mostly goes.** Slow and steady only wins a fair share against itself (24.9%). Patient did a little better (26.6%; 27.3% with racing).
  Slow and steady is still the best choice for the helper: it wins 33.5% against players who play the most and a fair share against players like itself, more on average than anything else.
- Holding back makes the game longer. Everyone playing patient: 33.3 rounds with 2 players (31.6 when everyone plays the most), 15.7 with 3 (13.5). Everyone playing slow and steady with 4: 12.1 rounds (7.9).

Real players are somewhere in between: most people play most of what they can, and some hold back.

### Three questions

**Can the pool run out with 4 players without anyone winning?** It can, but it's rare.
Once the pool is empty, a player who can't play passes; if nobody can play at all, the game ends and the lowest rack total wins (section 7).
With 4 players who play the most, the pool ran out in 34 of 40,000 games (0.085%, about 1 game in 1,200), and 17 of those games (0.0425%, about 1 in 2,400) ended with nobody able to go out.
When everyone plays slow and steady, it ran out in 2 of 24,000 games (about 1 in 12,000), and nobody was ever stuck.
With 2 or 3 players it never happened in 40,000 games each: the pool starts with 78 or 64 tiles, against 50 with 4 players.

**What are the odds of being dealt a winning hand?** About 1 in 82,000: 244 of 20 million dealt racks could go out on the first turn (all 14 tiles in sets worth 30 or more).
Going out on your first turn also gets easier the later you sit, because the players before you put down sets you can build on, unless you play with "play on after meld" switched off.
With 4 players, someone went out in the first round in 1 deal in 550: the 2nd player in 1 in 14,000, the 3rd in 1 in 2,900 and the 4th in 1 in 710.

**What are the odds of someone else winning before you meld?** With 4 players who play the most, 4.6% of players (about 1 in 22) never melded before someone went out; 9.2% (about 1 in 11) if their first rack couldn't meld.
With 3 players it's 0.17% (1 in 580) and with 2 players 0.0075% (1 in 13,000). When all 4 players play slow and steady, it's 1.1%: the game lasts longer, so there is more time to meld.

### Other facts from the same games (all on the Learn page)

- A freshly dealt rack can make its 30-point meld 49.8% of the time. By the end of round 4 (four turns each), about 70% of players have melded.
- Between players who play the most, a game lasts 31.6 rounds with 2 players, 13.5 with 3 and 7.9 with 4.
- Going first made no real difference with 2 or 3 players. With 4, the first player won slightly less than a fair share (24.2%).
- Being dealt jokers helps with 2 or 3 players: a player dealt both won 56.0% of 2-player games and 39.8% of 3-player games.
  With 4 players it made almost no difference (25.2% with no joker, 24.3% with one, 25.6% with both).

## 9. Rule options

The Rules page and Settings have three switches. They start at your house rules:

- **Points the initial meld needs**: 30. You can pick 20, 25, 30, 40 or 50.
- **Play on after your initial meld**: on, as you play (section 3). Off: the meld is your whole turn.
- **Jokers on the table move freely**: on, as you play (section 6).
  Off is the official rule. A joker on the table stays the tile it stands for until someone swaps that tile in from their rack.
  The freed joker must go back on the table in the same turn.

Changing them changes Find my move, the hints, the trainer and new games against the computer.
The statistics in section 8 were simulated with the house rules, so the Learn page says so when your switches differ.

Settled, and not switches:

- **When the pool runs out**, the lowest rack total wins (section 7), as in the official rules.
- **Who goes first** in games against the computer is random. Officially, everyone draws a tile and the highest number goes first, which is just as random.
