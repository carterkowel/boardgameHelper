# Cribbage Helper

A cribbage site for your phone: play the computer, practice the tricky decisions, or get help with a real game at the table.

**Live site:** https://carterkowel.github.io/boardgameHelper/ (open it on your phone and use "Add to Home Screen" to install it).

Rummikub is on hold. Its rules draft is in [docs/rummikub-rules.md](docs/rummikub-rules.md).

## What it does

**Play the computer**
- Four skill levels: Beginner, Casual, Strong and Expert.
- Five boards: Classic walnut, Speedway, Deep space, Garden snake and Minimal.
- A hint button for throwing and pegging.
- Take back your last move.
- Optionally count your own hands, with optional muggins.
- Your win/loss record for each level.
- A game in progress survives closing the browser.

**Help with a real game** (it only knows what you enter)
- **Count a hand:** every fifteen, pair, run, flush and nobs. You can also check your own count first.
- **What to throw:** all 15 ways to throw two cards, ranked, with the reasons. Near the end of a game it ranks them by chance of winning instead.
- **Pegging helper:** keeps the count and the points, and suggests your best card each turn.
- **Score tracker:** a board on your phone, with skunk lines, each player's chance of winning, and match totals.
- **Camera scanning:** point your phone's camera at your cards instead of tapping them in. See below.

**Trainer**
Four drills with instant feedback and streaks:
- count the hand
- best throw
- best pegging play
- pegging points

**Learn**
- What "perfect play" means.
- What simulations say about good play: points per deal, how the levels compare, what each part of strategy is worth, the best opening leads, and crib values for every throw.
- A win-chance calculator.

The rules used are in [docs/cribbage-rules.md](docs/cribbage-rules.md):
- 2 players, to 121
- skunk below 91, double skunk below 61
- muggins optional

The engine is written with 3 and 4 players in mind, but the screens are 2-player for now.

## Camera scanning

Tap **Scan** on the count, throw or pegging screens and hold your cards up to the camera, fanned so each corner shows. Each card is ticked off once it has been read in several frames in a row. When the hand is complete (or you tap **Done**) you check the cards, pick the starter, and they're filled in. You can also use a photo instead.

It's free and works offline: the cards are read on the phone itself, and no picture leaves it.

- **Model:** a YOLO11s detector that finds the printed rank-and-suit corner of each card. It is [lgd-cards-gen3](https://huggingface.co/sroot/lgd-cards-gen3), stored with int8 weights to cut the download from 38 MB to 10 MB ([scripts/quantize-card-model.py](scripts/quantize-card-model.py)).
- **Licence:** the model is AGPL-3.0. Where it comes from, and the change made to it, are in [src/cribbage/vision/model/NOTICE.md](src/cribbage/vision/model/NOTICE.md).
- **Runtime:** [ONNX Runtime Web](https://onnxruntime.ai/), in a background thread. It uses the phone's graphics chip (WebGPU) when it can, and otherwise the processor (WebAssembly) at a smaller picture size.
- **First use:** a one-time download of about 12 MB (processor) or 16 MB (graphics chip), compressed. The offline cache keeps it after that.
- **Accuracy:** it reads standard cards well. It struggles with unusual designs, and with corners that are tiny, blurred or covered. Always check the cards before using them.
- **Camera access:** browsers only allow the camera on https pages (like the live site) or on localhost. `npm run dev:phone` serves over plain http, so on your phone use **Use a photo** there instead.

## Running it

```sh
npm install
npm run dev          # open http://localhost:5173
npm run dev:phone    # also serves on your Wi-Fi: open http://<your-PC's-IP>:5173 on your phone
npm test             # all fast tests, including a full game played through the screens
npm run test:exhaustive   # scores all 12,994,800 possible hands against the published table (~5 min)
npm run build        # static site in dist/
```

Pushing to `main` runs the tests, builds the site and publishes it to the `gh-pages` branch, which GitHub Pages serves ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)).

## Where the numbers come from

The advice and statistics come from precomputed tables in `src/cribbage/data/`. You only need to rebuild them if the AI changes.

```sh
npm run build:tables   # crib values, pegging values and the per-deal point distributions
npm run build:stats    # the statistics on the Learn page (about 7 minutes on 12 cores)
```

- **Hand values** are exact: every one of the 46 possible starters is counted.
- **Crib values** come from 10,000 simulated cribs for each pair of ranks thrown, with the opponent throwing sensibly.
- **Pegging values** come from simulated pegging rounds with perfect play by both sides.
- **The computer's pegging** (Expert, and the hints) tries hundreds of guesses at the opponent's cards and searches each one to the end of the hand.
- **Win chances** are solved exactly from the point distributions of 400,000 simulated deals.

## Code layout

```
docs/                     rules write-ups (the spec)
scripts/                  table and statistics generators (Node, multi-threaded)
src/app/                  app shell: routing, settings, storage, icons
src/cribbage/core/        cards, scoring, pegging and the full game engine
src/cribbage/ai/          discard and pegging analysis, endgame, win probability, the computer players
src/cribbage/assist/      the pegging helper and score tracker for real games
src/cribbage/play/        games against the computer (saved as a list of moves)
src/cribbage/trainer/     trainer challenges and grading
src/cribbage/vision/      camera scanning: the card model, its background thread and the tracker
src/cribbage/ui/          pages and components (boards, cards, charts)
src/cribbage/data/        generated tables (don't edit by hand)
```

Tests sit next to the code they test (`*.test.ts`).
