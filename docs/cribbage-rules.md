# Cribbage: the rules this helper uses

This is my understanding of the rules. The helper's scoring code follows it exactly.
If anything differs from how you play, tell me and I'll update this doc and the code.
**Questions I need you to answer are at the bottom.**

Scope for now: **2 players, standard game to 121.**

---

## 1. The basics

- Standard 52-card deck, no jokers.
- First player to **121 points** wins.
- The game ends **the instant** someone reaches 121, even in the middle of a hand.

## 2. Card values and ranks

| Card    | Value (for adding to 15 and 31) | Rank (for pairs and runs) |
|---------|---------------------------------|---------------------------|
| A       | 1                               | Lowest card               |
| 2 to 10 | Face value                      | Face value                |
| J, Q, K | 10 each                         | J, Q, K are 3 different ranks |

- Pairs go by **rank**, not value. J + Q is **not** a pair, even though both are worth 10.
- Ace is always low. A-2-3 is a run. Q-K-A is **not** a run.

## 3. How one hand goes

1. **Deal.** The dealer gives each player 6 cards. The deal alternates every hand.
2. **Discard to the crib.** Each player puts 2 cards face down into the **crib**.
   The crib belongs to the dealer, who scores it at the end of the hand. Each player now has 4 cards.
3. **Cut the starter.** The non-dealer cuts the deck and the dealer turns over the top card.
   This card is the **starter**. It counts as a 5th card for both hands *and* the crib.
   - If the starter is a **Jack**, the dealer scores **2** right away ("his heels").
4. **Pegging (the play).** Players take turns laying cards face up and keep a running total. See section 4.
5. **The show (counting).** Hands are counted in this order: **non-dealer's hand, then dealer's hand, then the crib.**
   The order matters at the end of a game, because the non-dealer can reach 121 first. See section 5.

## 4. Pegging (the play)

How it works:

- The non-dealer plays first. Players alternate laying one card at a time and saying the new running total.
- The running total can never go **over 31**.
- If you can't play a card without going over 31, you say **"Go"**. Your opponent keeps playing as many cards as they can (still 31 or under).
- Whoever laid the last card before the count resets scores **1 for the go**, or **2 if the total is exactly 31**. (Exactly 31 scores 2 in total, not 2 + 1.)
- The count then resets to 0. The player who did **not** lay the last card starts the new count.
- Keep going until all 8 cards are played. Whoever lays the very last card scores **1 for last card**, or 2 if it makes exactly 31.

Points during pegging (only cards played since the last reset count):

| When you lay a card and...                                         | Points |
|--------------------------------------------------------------------|--------|
| the running total becomes exactly 15                               | 2      |
| the running total becomes exactly 31                               | 2      |
| it's the same rank as the card just before it (pair)               | 2      |
| it makes 3 of the same rank in a row                               | 6      |
| it makes 4 of the same rank in a row                               | 12     |
| it and the cards just before it make 3+ consecutive ranks, in any order (run) | 1 per card in the run |
| you played the last card before a reset (go)                       | 1      |
| you played the last card of the hand                               | 1      |

Pegging details:

- Points stack. A card that makes 15 **and** a pair scores 4.
- Runs don't need to be played in order: 4, 6, 5 is a run of 3. A 3 or a 7 next would make it a run of 4.
- Runs must be the most recent cards with nothing in between. 4, 5, 5, 6 scores **no** run when the 6 is played, because the second 5 breaks it.
- Pairs work the same way: 7, 7, 3, 7 does not make three of a kind, because the 3 breaks it.

## 5. The show (counting a hand)

Each hand is counted as 5 cards: your 4 cards plus the starter. The crib is counted the same way: its 4 cards plus the starter.

| What                                                             | Points |
|------------------------------------------------------------------|--------|
| **Fifteen**: each different group of cards that adds up to 15    | 2 each |
| **Pair**: each pair of cards with the same rank                  | 2 each (3 of a kind = 3 pairs = 6, 4 of a kind = 6 pairs = 12) |
| **Run**: 3 or more consecutive ranks                             | 1 per card in the run |
| **Flush in your hand**: all 4 hand cards are the same suit       | 4, or 5 if the starter matches too |
| **Flush in the crib**: all 4 crib cards **and** the starter are the same suit | 5 (a 4-card flush does **not** count in the crib) |
| **Nobs**: a Jack in your hand or crib with the same suit as the starter | 1 |

Counting details:

- A card can be used in many different combinations. In 5-5-5-J with a 5 starter, every 5 gets reused over and over.
- Duplicate runs all count. 3-4-4-5 is two runs of 3 (6 points) plus a pair (2 points) = 8, before fifteens. This is a "double run".
- Only the longest run counts. 3-4-5-6 is one run of 4 (4 points). It does not also count as two runs of 3.
- If the starter itself is a Jack, nobody gets nobs for it. The dealer already got 2 for his heels when it was cut.
- The best possible hand is **29**: 5-5-5-J in your hand, and the starter is the 5 that matches the Jack's suit.
- Some totals can't happen: **19, 25, 26 and 27**. ("19" is slang for a zero hand.)

## 6. Winning

- First to 121 wins, and the game stops the moment that happens.
- **Skunk**: the loser finishes below 91 (31 or more points behind). This counts as winning 2 games.

---

## Questions for you

1. **Players**: Is 2-player enough, or do you also want 3-player and 4-player? (In those, everyone gets 5 cards and throws 1 to the crib.)
2. **Muggins**: Do you play that your opponent can claim any points you forget to count? (If yes, the app could show "points you missed".)
3. **Skunks**: Do you count skunks? Do you count a "double skunk" (loser below 61)?
4. **Game length**: Do you always play to 121, or sometimes a short game to 61?
5. **House rules**: Do you play any rule not listed above? For example, letting a 4-card flush count in the crib.
