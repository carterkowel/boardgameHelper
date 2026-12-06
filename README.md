# Cribbage Helper

A cribbage site for your phone: play the computer, practise the tricky decisions, or get help with a real game at the table.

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
- **Camera scanning** (optional): photograph your cards instead of tapping them in. See below.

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

Scanning sends the photo to Claude (Anthropic's AI model), which reads the cards.

1. Create an API key at https://console.anthropic.com/settings/keys. A small monthly spend limit is a good idea.
2. In the app, open **Settings → Camera scanning** and paste the key.

The key is stored only in your browser on that device, and the app sends it only to Anthropic. Your other GitHub Pages sites share this site's address (`<owner>.github.io`), so their pages could read it too: use a key with a small spend limit. Each photo costs roughly 3¢ with the default model (Claude Opus 5.5). Sonnet 5.5 (about 1.5¢) and Haiku 5.5 (about 0.1¢) are cheaper options in Settings. Always check the cards it fills in before relying on them.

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
src/cribbage/vision/      camera scanning
src/cribbage/ui/          pages and components (boards, cards, charts)
src/cribbage/data/        generated tables (don't edit by hand)
```

Tests sit next to the code they test (`*.test.ts`).
