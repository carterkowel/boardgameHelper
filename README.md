# Boardgame Helper

A personal phone and browser helper for **Cribbage** and **Rummikub**. It counts scores, checks which moves are legal, and will eventually suggest strategy.

## Rules

All the game logic is built on these write-ups.

- [Cribbage rules](docs/cribbage-rules.md): confirmed
- [Rummikub rules](docs/rummikub-rules.md): draft with open questions (on hold while we focus on cribbage)

## Running it

```sh
npm install
npm run dev          # open http://localhost:5173
npm run dev:phone    # also serves on your Wi-Fi: open http://<your-PC's-IP>:5173 on your phone
npm test             # fast tests (scoring + UI)
npm run test:exhaustive   # scores all 12,994,800 possible cribbage hands against the published table (~5 min)
npm run build        # static site in dist/
```

## What works today

**Cribbage hand/crib counter.** Tap in your 4 cards and the starter. It shows the total and lists every fifteen, pair, run, flush and nobs.
Switch to **Crib** to use the crib flush rule.

## Roadmap

### Cribbage
1. ✅ **Hand/crib counter** with manual card entry.
2. **Pegging counter**: enter cards as they're played and see the points for each one.
3. **Discard advisor**: rank all 15 ways to throw 2 cards from your 6.
   Each option is scored by your expected hand points over all 46 possible starters, plus the expected crib points (added if it's your crib, subtracted if it's your opponent's).
4. **Pegging advisor**: which card to play next, given what's been played and what your opponent could still be holding.
5. **Strategy stats**: simulate thousands of games to get baseline averages (hand, crib, pegging; dealer vs. non-dealer) for different strategies, like "maximize my hand only" vs. "full expected value".
6. **Camera scan**: photograph the cards and have them filled in for you.

### Rummikub (starts once the rules are confirmed)
1. **Tile entry and set checker**: enter your rack and the table, and see which sets are valid.
2. **Initial meld finder**: can you reach 30 points using only your rack?
3. **Move finder**: given the table and your rack, find the play that gets the most tiles out, including rearranging the table. Explain it step by step, or say "draw".
4. **Hold-back advice**: point out when not playing a legal move is smarter.
5. **Camera scan** of the table and rack.

## How the harder parts will work

- **Rummikub move finder.** Rearranging the whole table is a search problem.
  The well-studied approach is integer linear programming: choose which valid sets to build so that every table tile is used and as many rack tiles as possible are played.
  It can run in the browser with a WebAssembly solver, or with a custom search. I'll pick one when we get there.
- **Camera scanning.** There are two options:
  - Send the photo to a vision AI model. This is the fastest to build, but it needs internet and an API key, and costs a little per scan.
  - Run a card/tile detection model on the phone. This is free and works offline, but it's much more work and less reliable for Rummikub tiles.

  The plan is to start with the first option.
- **On your phone.** This is a static site. It can be hosted free on GitHub Pages so it's always on your phone, and later made installable to the home screen.

## Code layout

```
docs/                  rules write-ups (the spec)
src/shared/            helpers used by both games
src/cribbage/          cards, scoring engine, counter UI (+ tests next to each file)
```
