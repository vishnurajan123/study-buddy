# Phase 6: learning loop and dashboard

Phase 6 makes the app plan your studying: flashcards come back when you are about to forget them (FR-19), every answer moves a mastery score per topic (FR-20), weak topics get extra practice (FR-21), and the Today page shows where you stand (FR-22). One section per step.

Plan (approved 2026-12-16): 1 rules and tables, 2 review API, 3 weak-topic practice quizzes, 4 dashboard API, 5 review UI, 6 Today page, 7 checkpoint (answer one topic wrong for two simulated days: its cards come back more often and new questions appear).

## Step 1: the rules and the tables

### 1.1 SM-2: when a card comes back

Spaced repetition rests on one observation: each time you recall a fact just before you would have forgotten it, the next forgetting takes longer. So the gaps between reviews should grow. SM-2 (SuperMemo, 1987; Anki started from it) is a small rule for how fast:

- You grade each recall from 0 to 5. The review screen's buttons send **Forgot 1, Hard 3, Good 4, Easy 5**.
- Remembered (3 or more): the gap becomes 1 day, then 6 days, then the previous gap times the card's **ease factor** (EF). A card graded Good every time comes back after 1, 6, 15, 38 days.
- Forgotten (below 3): back to 1 day, and the count of recalls in a row restarts.
- The EF starts at 2.5 and moves with every grade, never below 1.3: `EF + 0.1 - (5 - q) * (0.08 + 0.02 * (5 - q))`. That is +0.1 for Easy, 0 for Good, -0.14 for Hard, -0.54 for Forgot. A card you often find hard gets a lower EF, so its gaps grow more slowly.

`src/review/sm2.ts` is a **pure function**: it takes the card's state and a grade, and returns the new state. No database, no clock. That is why its unit tests can check every case with plain numbers (`sm2.spec.ts`), with the arithmetic written next to each expectation.

Two details:

- The new gap uses the EF from *before* the review, as in SM-2; the grade changes how fast the *next* gaps grow.
- SuperMemo's own description leaves the EF alone after a forgotten card; the SRS says the EF changes "after every review". We follow the SRS: a card you forgot also loses ease, so it comes back more often afterwards.

### 1.2 Mastery: how well you know a topic

```
mastery' = 0.7 * mastery + 0.3 * x      x = 1 for a right answer, 0 for a wrong one
```

Each answer moves the score 30% of the way toward 1 or 0. This is an **exponential moving average**: the newest answer counts 30%, the one before 21%, then 15%, and so on, so old mistakes fade out. The order of answers matters: right, right, wrong ends at 0.53, while wrong, right, right ends at 0.68.

Both quiz answers and card reviews count (a grade of 3 or more is right).

A topic starts at 0.5, "not known yet". The weak line is 0.6 (FR-21), so a new topic would be weak before you answered anything, and every weak topic triggers new questions from the model (tokens). So a topic only counts as weak **after 3 answers** (`isWeak` in `src/review/mastery.ts`).

### 1.3 The tables (migration 0009)

| Table / column | What it holds |
| --- | --- |
| `card_reviews` | One row per card that has been reviewed: ease factor, interval, recalls in a row, `due_at`, last grade, last review time. A card with no row is **new**. The card id is the primary key, so a card cannot have two states. |
| `reviews` | Every grade ever given, with its time. Not in the SRS: `card_reviews` keeps only the latest state, and the streak and activity chart need every day you studied. |
| `topics.mastery`, `topics.answer_count` | The score and how many answers moved it. On the topic itself, because a topic has exactly one owner. |

Two database ideas are new here:

- **CHECK constraints.** `between 0 and 5` on grades and `between 0 and 1` on mastery. The database refuses a bad value whatever code writes it; tried by hand: `update topics set mastery = 1.5` fails with `violates check constraint "topics_mastery_range"`.
- **`double precision`, not `real`.** `real` is a 4-byte float and stores 0.65 as 0.649999976; `double precision` (8 bytes) shows 0.65.

`card_reviews` copies the owner's `user_id`, like `answers` does, with an index on `(user_id, due_at)`. The review queue asks "this user's cards due before X", and that index answers it without joining up through topics and documents. Step 4 looks at this with `EXPLAIN`.

### 1.4 A clock you can move

Spaced review depends on time: "due in 6 days", "studied yesterday". Code that calls `new Date()` directly can only be tested by waiting. So the current time is a service, `Clock` (`src/common/clock.ts`, a global module), and the e2e tests replace it with a `TestClock` that a test moves forward with `clockOf(app).travel(1)`. It is the same idea as mocking `Date.now` in a React Native test, done through Nest's dependency injection (`overrideProvider(Clock)`).

### 1.5 Checked

- Unit: `sm2.spec.ts` (intervals 1, 6, 15, 38; ease changes per grade; the ease used for the interval; forgetting; the 1.3 floor; bad grades refused) and `mastery.spec.ts` (the 30% step, order matters, bounds, weak only after 3 answers). 144 in all.
- e2e: 60, unchanged (nothing uses the new tables yet).
- The migration applied; the CHECK constraint refuses a mastery of 1.5.
