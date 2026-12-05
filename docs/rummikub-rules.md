# Rummikub: the rules this helper uses

This is my understanding of the rules. The move finder will follow them exactly.
If anything differs from how you play, tell me and I'll update this doc before writing any Rummikub code.
**Questions I need you to answer are at the bottom.**

Scope for now: **the standard edition, 2 to 4 players.**

---

## 1. The tiles

- 106 tiles in total.
- Numbers 1 to 13 in 4 colors (black, red, blue, orange). There are **two copies** of every tile, which makes 104 tiles.
- Plus **2 jokers**.
- Each player starts with **14 tiles** on their rack. The rest stay face down as the **pool**.

## 2. Valid sets

At the end of every turn, every tile on the table must be part of a valid set. There are two kinds:

| Set       | Rule                                                 | Example                      |
|-----------|------------------------------------------------------|------------------------------|
| **Group** | 3 or 4 tiles with the same number, all different colors | 7 red, 7 blue, 7 black    |
| **Run**   | 3 or more tiles of the same color with consecutive numbers | 4 blue, 5 blue, 6 blue, 7 blue |

- 1 is always low and 13 is always high. 12-13-1 is **not** a run.
- A group can't have two tiles of the same color, so a group has at most 4 tiles.
- A run can be anywhere from 3 to 13 tiles long.
- The two identical copies of a tile can't be in the same set, but they can be in different sets.

## 3. Your first play: the initial meld

- Until you've made your initial meld, you can't touch anything already on the table.
- Your initial meld is one or more **new** sets made **only from tiles on your rack**. Together they must add up to at least **30 points**. Points are the numbers on the tiles.
- A joker counts as the number of the tile it stands in for.
- If you can't make your initial meld (or choose not to), you draw a tile.

## 4. A normal turn

On your turn you do **exactly one** of these:

- **Play**: move at least one tile from your rack onto the table.
- **Draw**: take one tile from the pool. Your turn is then over, and you can't play after drawing.

If the pool is empty and you can't play, you pass.

## 5. Rearranging the table

Once you've made your initial meld, you can rearrange **any** sets on the table, not just your own.
Anything goes, as long as these are all true by the end of your turn:

- Every tile on the table is in a valid set.
- You played **at least one** tile from your rack.
- No tile went from the table into your rack.

Examples of legal moves:

- Add a tile to either end of a run, or add the 4th color to a group of 3.
- Take a tile from the end of a run (or out of a group of 4) and use it somewhere else, as long as what's left is still valid.
- Split a run in the middle. For example, add your red 5 to red 3-4-5-6-7 to make red 3-4-5 and red 5-6-7.
- Break sets apart completely and rebuild the tiles into different sets.

Official rules also have a time limit. If you can't finish a valid table, you put everything back, take your tiles back, and draw 3 penalty tiles.
The helper will only ever suggest moves that end with a valid table, so this rule shouldn't come up.

## 6. Jokers

- A joker can stand in for any tile.
- You can take a joker off the table by swapping in the **exact tile it stands for** (same number and same color).
  In a group of 3, the joker can be swapped for either of the missing colors.
- You must play the joker you took **in the same turn**, as part of a new set.
- You can't take a joker until you've made your initial meld.
- If someone else goes out while you still have a joker on your rack, it costs you **30 points**.

## 7. Ending a round and scoring

- The first player to empty their rack wins the round.
- Every other player adds up the tiles left on their rack (a joker counts as 30). That total is their **negative** score for the round.
- The winner scores the **sum of everyone else's totals** as a positive score.
- If the pool runs out and nobody can play, the round ends. The player with the **lowest rack total** wins.

## 8. What the helper will do with these rules

- **"Can I make my initial meld?"** Look for sets made only from your rack that add up to 30 or more.
- **"Can I play anything?"** Find a way to get at least one rack tile onto the table so that every table tile ends up in a valid set.
  If there's more than one way, it shows the play that gets the most tiles off your rack. Otherwise it tells you to draw.
  It explains the move step by step ("split this run here, add your red 5...").
- **"Should I play it?"** Point out when holding tiles back might be smarter. This is strategy, not rules, so it's a later feature.

---

## Questions for you

1. **Initial meld**: Is it 30 points in your games? (Some people play 25 or 50.)
2. **Initial meld turn**: On the turn you make your initial meld, can you **also** add to or rearrange the table?
   I've assumed **no**, so you wait until your next turn.
3. **Jokers**: When you take a joker off the table, can the replacement tile come from the table, or only from your rack?
   Does the joker have to be played with tiles from your rack?
4. **Pool runs out**: How do you score the round when nobody goes out?
5. **Players**: How many people do you usually play with? This affects the strategy advice, not the rules.
