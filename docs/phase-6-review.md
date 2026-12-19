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

## Step 2: the review API

### 2.1 What you get

| Route | What it does |
| --- | --- |
| `GET /api/review/queue?tz=Asia/Kolkata` | Today's cards: **due** ones first, then up to 20 **new** ones, then **extra** ones from weak topics. Each card says which (`reason`), with its topic and document. Reported cards are left out. |
| `POST /api/review/:cardId` `{ grade }` | Records a grade from 0 to 5 (201). Returns the next interval, the due date and the topic's new mastery. |

Quiz answers (`POST /api/quizzes/:id/answers`) now move mastery too. Schemas: `core/src/review.ts` (`REVIEW_GRADES` maps the buttons Forgot/Hard/Good/Easy to 1/3/4/5).

### 2.2 "Today" depends on where you are

A card due "tomorrow" should show up all of tomorrow, from the student's midnight. The server runs in UTC, so in India its day would end at 5:30 in the morning. So the client sends its time zone (`?tz=`, the IANA name the browser gives: `Intl.DateTimeFormat().resolvedOptions().timeZone`), and Postgres works out where the day starts and ends (`src/review/day.ts`):

```sql
date_trunc('day', now AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
```

The first `AT TIME ZONE` turns a moment into the wall-clock time in India; `date_trunc` cuts it to midnight; the second turns that midnight back into a moment. Postgres knows every zone's rules, summer time included: the test checks that 29 March 2026 in London is 23 hours long. An unknown zone is a 400 (`timeZoneSchema` asks `Intl` whether it knows the name).

### 2.3 The queue in three parts

- **Due:** `card_reviews.due_at` before the end of today, oldest first (at most 200).
- **New:** cards with no `card_reviews` row (a LEFT JOIN that finds nothing), in the order of the notes. At most 20 a day, counting cards whose first review was today: each new card brings reviews on the following days, so a student who adds 200 cards is not handed 200 at once.
- **Extra (FR-21):** for each weak topic (mastery below 0.6 after 3 answers), weakest first, `ceil(10 * (1 - mastery))` more of its cards: 7 at 0.3, 5 at 0.5. Due-soonest first, and never a card already reviewed today, or the same extras would return each time the queue is opened.

An extra card is graded like any other: SM-2 moves it, so a forgotten one comes back tomorrow. That is how a weak topic's cards "come back more often".

### 2.4 One grade, one transaction

`POST /review/:cardId` does four things, all or nothing (`db.transaction`):

1. Find the card if it is the user's, and lock its row (`FOR UPDATE OF cards`).
2. Read its SM-2 state (or `NEW_CARD`), run `sm2()`, and **upsert** the state: `INSERT ... ON CONFLICT (card_id) DO UPDATE`, one statement for the first review and every later one.
3. Add a row to `reviews` (the history).
4. Move the topic's mastery (`recordAnswer`, `src/review/topic-mastery.ts`), which locks the topic row.

Why the locks: without them, two grades at the same moment (a double click, two tabs) would both read the same state and both write their own result, so one would be lost. This is a **lost update**. With the lock, the second waits and builds on the first. The e2e test sends two grades at once and expects 2 repetitions and an answer count of 2.

`recordAnswer` keeps the formula in TypeScript (`mastery.ts`) and locks the row, instead of `UPDATE topics SET mastery = 0.7 * mastery + 0.3` in SQL. The SQL version would also be safe, but the formula would then live in two places.

### 2.5 Tests

`test/review.e2e-spec.ts` (8), with the fake clock moved forward a day where needed:

- day bounds in India, UTC and London on its 23-hour day;
- a new user's queue: new cards in order, reported and other users' cards left out;
- Good, Good: 1 day, then 6; the card leaves today's queue and is `due` the next day; two history rows;
- Good, Good, Forgot: back to 1 day, ease 1.96, mastery 0.5285 and weak;
- at most 20 new cards a day, more the next day;
- a weak topic at 0.3 gets exactly 7 extra cards, a strong one none; a reviewed extra is not offered again today;
- two grades at once: none lost;
- 400 for bad grades, unknown time zones and ids that are not UUIDs; 404 for another user's or an unknown card.

`test/quizzes.e2e-spec.ts` now also checks that a right then a wrong answer leave the topic at 0.455 after 2 answers, and that the refused repeat did not count.

## Step 3: practice quizzes for weak topics

### 3.1 What happens

FR-21: when a topic's mastery falls below 0.6, "the system generates 5 new questions from that topic's unused chunks at one difficulty level lower". In this app:

1. An answer (a card review or a quiz answer) leaves its topic weak (below 0.6 after at least 3 answers).
2. **After** the answer's transaction commits, a job is added to the **`practice` queue** (job id = topic id, so one per topic at a time). Adding it inside the transaction could let the worker start before the answer is saved.
3. The worker (`PracticeService.make`) looks at the topic as it is now and makes a quiz only if:
   - the topic is still weak (later answers may have lifted it);
   - no practice quiz for it is still waiting to be taken (another would only pile up);
   - none was made in the last 24 hours (each costs about 3,000 model tokens);
   - the topic has excerpts (a topic with only the student's own cards has no notes to ask about).
4. The quiz is saved with `quizzes.kind = 'practice'` (migration 0010; the student's own are `'chosen'`). Both kinds go through the same code: `QuizzesService.makeQuiz` (model call, checks, save), so practice questions get every NFR-7 check and the page from their quote.

The worker returns what it decided (`made`, `not weak`, `one waiting`, `made recently`, `no text`, `gone`). BullMQ keeps that as the finished job's `returnvalue`, and the e2e test reads it.

### 3.2 Which excerpts, which difficulty

- **Unused first:** each excerpt is counted by how many questions already cite it (`LEFT JOIN questions ... GROUP BY chunks.id`, `count(questions.id)` is 0 for unused). `pickPracticeExcerpts` takes them least used first while they fit 6,000 characters, then puts them back in document order.
- **One level lower:** the difficulty of the topic's most recently answered question, one step easier (`easier`: hard to medium, medium to easy, easy stays easy). A topic made weak by card reviews alone has no answered question, so it counts as medium and gets easy questions. The prompt then asks for one level instead of a mix: `Every question is "easy": recall a fact the excerpt states directly.`

### 3.3 Who calls whom

`ReviewService` (card grades) and `QuizzesService.answer` (quiz answers) both need to ask for practice, and the practice worker needs `QuizzesService.makeQuiz`. If one service did all three jobs, `QuizzesService` and the practice service would need each other: a dependency cycle, which Nest refuses (or needs `forwardRef`). So the asking is a separate small service, `PracticeQueue`, with no dependencies of its own:

```
ReviewService ---> PracticeQueue <--- QuizzesService <--- PracticeService (worker)
```

`QuizzesModule` exports `PracticeQueue`; `ReviewModule` imports `QuizzesModule`. If Redis is down, `request()` logs a warning and the answer still succeeds: practice is a bonus, the answer is the student's work.

### 3.4 Tests

- Unit (`generation.spec.ts`, 3 more): `easier`, the single-difficulty instruction, unused-first excerpt picking (skipping a big one for a smaller one that fits).
- e2e (`test/practice.e2e-spec.ts`): 2 wrong answers do not queue anything; the 3rd makes a practice quiz with 1 to 5 questions, all from the topic's own excerpts; another wrong answer gives `one waiting`; after answering it, `made recently`; with the clock a day later, a second quiz.
- A test-suite lesson: the NFR-7 quiz test counted **every** question in the database before and after. The new practice test deletes questions in parallel (test files run at the same time against one database), so the count could drop. It now counts only its own user's questions. And the practice test waits on a shared queue whose worker takes one job at a time, so it gets 30 s instead of Vitest's default 5 s. The suite then passed 3 runs in a row.

Not yet tried with the real model: that is part of the step 7 checkpoint (today's Groq quota went to the Phase 5 checkpoint).

## Step 4: the dashboard API

### 4.1 What you get

`GET /api/dashboard?tz=Asia/Kolkata` returns everything the Today page needs in one request (`core/src/dashboard.ts`):

| Field | What it is |
| --- | --- |
| `today` | The student's date, `2026-12-16` |
| `review` | `{ due, new, extra }`: the counts of today's queue |
| `streak` | `{ days, studiedToday }`: days in a row with a review or a quiz answer |
| `activity` | The last 14 days, oldest first: reviews and quiz answers per day |
| `topics` | Mastery per topic (FR-20), with `answerCount` and `weak` |
| `practiceQuizzes` | Practice quizzes not finished yet (FR-21) |

The review counts come from `ReviewService.queue` itself, not from a second set of `count(*)` queries. Two copies of the queue's rules could drift apart, and then the page would promise 12 cards and show 10.

### 4.2 SQL that groups

**Activity per day** (`DashboardService.activeDays`):

```sql
select day::text, sum(is_review)::int as reviews, sum(is_answer)::int as answers
from (
  select (reviewed_at at time zone $tz)::date as day, 1 as is_review, 0 as is_answer
    from reviews where user_id = $user and reviewed_at >= $since
  union all
  select (answered_at at time zone $tz)::date, 0, 1
    from answers where user_id = $user and answered_at >= $since
) events
group by day
```

- `UNION ALL` stacks the rows of two queries into one list (`UNION` without `ALL` would also remove duplicates, which costs a sort and would merge two reviews in the same second).
- `AT TIME ZONE ... ::date` gives each event the student's calendar date, so a review at 01:00 in India counts on the Indian day.
- `GROUP BY day` makes one row per date; `sum()` counts each kind.

Days are then just labels (`'2026-12-16'`): `src/dashboard/days.ts` counts the streak and lists the last 14 days with plain date arithmetic, unit-tested (month ends, leap days, a missed day). A streak still counts yesterday's run while today is not over (`studiedToday: false`), so opening the app in the morning does not show 0.

**Practice quizzes not finished** use `HAVING`:

```sql
... group by quizzes.id
having count(answers.id) < count(questions.id)
```

`WHERE` filters rows before they are grouped; it cannot say "fewer answers than questions", because those counts only exist per group. `HAVING` filters the groups.

### 4.3 Why a query is slow: EXPLAIN ANALYZE

`EXPLAIN ANALYZE <query>` runs the query and shows the **plan** Postgres chose: which table it read and how (`Seq Scan` = every row; `Index Scan` / `Bitmap Index Scan` = jump to the matching rows through an index), how many rows each step produced and removed, and the time. Our dev data is too small to show a difference (with 30 rows, reading everything is fastest), so `docs/sql/explain-review.sql` makes 200 users with 200,000 reviews and one heavy user with 4,000 cards inside a transaction, compares plans, and rolls everything back. Run it yourself:

```
docker exec -i studybuddy-postgres psql -U studybuddy -d studybuddy -q < docs/sql/explain-review.sql
```

Measured (2026-12-16):

| Query | Plan | Time |
| --- | --- | --- |
| A. one user's reviews of the last year, with index `reviews(user_id, reviewed_at)` | Bitmap Index Scan, 1,000 rows | 0.58 ms |
| B. the same with the index dropped | Parallel Seq Scan, 199,000 rows removed by the filter | 12.7 ms |
| C. due cards, owner checked only through `documents.user_id` | Seq Scan on `card_reviews`, 7,989 rows removed | 1.9 ms |
| D. due cards, also `card_reviews.user_id = $user` | Bitmap Index Scan on `card_reviews_user_due_idx`, 59 rows | 1.0 ms |

- A vs B: without the index, Postgres reads all 200,000 reviews to keep 1,000. That cost grows with every review anyone makes; the index makes it depend only on this user's rows.
- C vs D: this is why step 2 repeats the owner check on `card_reviews`. Without it, Postgres cannot use the `(user_id, due_at)` index, because the user id is only known through the join.
- A trap found on the way: the first version of the script passed the user id as a subquery (`user_id = (select id from users where ...)`). The planner could not see the value, guessed, and C and D got the same plan. The app sends the id as a value, so the script now does too (`\gset`). When testing a plan, give it the same kind of input the app gives.

### 4.4 Tests

- Unit (`days.spec.ts`, 5): date arithmetic across months, a leap day and a summer-time day; the last n days; streaks with today done, today not yet, a missed day, none.
- e2e (`test/dashboard.e2e-spec.ts`, 4): an empty dashboard; `today` in UTC+14 and UTC-11 (always different dates) and a 400 for an unknown zone, 401 without a token; over three simulated days: new -> due counts, streak 1, then 1 (not yet today), 2, then 0 after a missed day, activity per day, mastery per topic; a practice quiz listed until all its questions are answered, and quiz answers counted as activity.
- One more race, in the practice test this time: the test called `PracticeService.make()` directly while a queued job for the same topic might run in parallel, and both made a quiz (3 instead of 2). In the app only the queue calls `make()`, and BullMQ never runs two jobs with the same id (the topic id) at once, so the test now waits for the job before calling it. The suite passed 3 runs in a row (74 tests).

## Step 5: the review page

### 5.1 What you get

`/review` (sidebar: Review) goes through today's queue one card at a time, laid out like the Figma "Review session" screen:

- Progress on top ("Card 3 of 7"), the card's topic, and why it is here: **Due** (SM-2 planned it for today), **New** (never reviewed), **Extra practice** (its topic is weak).
- The same lined index card as study mode (`components/topics/flashcard.tsx`), with the source tag, Edit and Report.
- Four grade buttons below: Forgot, Hard, Good, Easy. They stay disabled until the answer shows: grading a card you have not checked would teach SM-2 the wrong thing.
- Keys: Space shows the answer, 1 to 4 grade it. The keys are positions on the keyboard; the SM-2 grade each button sends is `REVIEW_GRADES` in core (1, 3, 4, 5), so the screen and the API cannot disagree about what "Hard" means.
- Phones (375 px): a 2 x 2 grid without the key chips, as in Figma "06 Review session (mobile)".

When the round ends, a summary: answers per button, each topic's mastery after the round, and the weak topics (a practice quiz is made for each in the background, at most one a day; step 3).

### 5.2 A round works from a fixed deck

`ReviewSession` reads the queue once and hands the cards to a `Round`, which copies them into state (`useState(initial)`). Grading a card does not refetch the queue (`refetchType: 'none'` in `use-submit-review.ts` only marks it old), and a refetch that does happen (window focus, an edit) does not touch the deck. Otherwise the card you are looking at could jump away mid-answer.

When the round ends, the summary reads the queue again (mounting a new `useReviewQueue()` on a query marked old fetches it). Answering cards can change the queue: a topic that turned weak adds extra cards. If there are some, the summary offers "Review N more cards", which starts a new `Round` with `key={round}`: a new key is a new component, so all of its state starts over (in RN, the same trick resets a screen).

One bug found while writing it: the empty-queue message was first decided by `ReviewSession` from the latest data. The re-read at the end of a round often returns 0 cards, which swapped the summary for "Nothing to review". Now only the first read decides loading/error, and `Round` decides "nothing to review" from its own deck.

### 5.3 Reused, made a little wider

- `Flashcard` takes `FlashcardContent` (the five fields it shows) instead of a whole `CardDto`: a review card (`ReviewCardDto`) has a different shape but the same fields.
- `CardFormDialog` takes the fields it edits and an `onSaved(card)` callback. The review session keeps a small map of edits made during the round, so an edit shows on the card at once. (The form's Cancel button had been calling the same callback as Save; it now has its own, which TypeScript caught when `onSaved` started to expect a card.)
- `refreshCards` (after any card change) also marks the review queue old: a new card joins it, a reported or deleted one leaves it.
- Reporting a card during review skips it (no grade) and it stays out of review until fixed.

### 5.4 The time zone bug the browser found

The first browser run showed "Internal server error". Edge sends the browser's time zone as **`Asia/Calcutta`**, not `Asia/Kolkata`. Both are names for India, but they come from two naming lists:

- **IANA** (the tz database) renamed it Kolkata in 2008 and keeps the old name only as an alias.
- **CLDR** (Unicode's locale data, which Chrome and Edge use for `Intl`) still calls it Calcutta.

`Intl` accepts both, so `timeZoneSchema` let it through. Postgres reads the tz database that Debian ships, and since 2024 Debian puts the old aliases in a separate package (`tzdata-legacy`) that our Postgres image does not have. So the SQL failed. The step 2 tests never sent a Chromium name.

Comparing `Intl.supportedValuesOf('timeZone')` in Node (Chrome's engine, V8) with `pg_timezone_names` gave exactly 18 such names; Bun (Safari's engine) uses none. The fix has two parts:

1. `TIME_ZONE_RENAMES` in `core/src/review.ts`: the 18 renames, applied by `timeZoneSchema` (`.transform`). `Asia/Calcutta` arrives as `Asia/Kolkata`.
2. `TimeZones.check(tz)` (`server/src/common/time-zones.ts`), called by the review and dashboard controllers: any other name Postgres does not know (for example `US/Eastern`, which Intl still accepts) is a 400 `Unknown time zone`, not a 500. It reads `pg_timezone_names` once (the view reads ~600 files) and keeps the list.

Lesson: when two systems check the same value, check it against the one that will use it. e2e tests now send `Asia/Calcutta` (200) and `US/Eastern` (400) to both endpoints.

### 5.5 Tests

- e2e: 74 pass (the time zone cases added to `review.e2e-spec.ts` and `dashboard.e2e-spec.ts`); unit 152.
- Browser (headless Edge, real API, no model calls), 22/22: an empty user sees "Nothing to review" and the Review link is current; 7 cards, the due one first and tagged Due; buttons disabled and key 1 ignored before the answer shows; 375 px: 2 x 2 grid, no key chips, nothing wider than the screen; an edit shows at once; Space/1/4/click all grade; a reported card is skipped; summary counts 4/1/0/1, Glycolysis weak; "Review 1 more card" brings the extra card (tagged Extra practice); then "Done for today". In the database: grades 1,1,1,1,3,4,5, 7 card states, the report and the edit saved, mastery Glycolysis 0.3841 after 5 answers and Osmosis 0.755 after 2; a reload shows nothing left today.

## Step 6: the Today page

### 6.1 What you get

`/` (Today) is laid out like the Figma "01 Today" screen (FR-22):

| Part | Shows | Data from |
| --- | --- | --- |
| Review hero (navy) | "3 cards to review today", about how long (40 s a card, from Figma's own "12 cards, about 8 minutes"), which weak topic the extra cards are for; Start review, Take a quiz; the first card on the card stack | `GET /dashboard` counts, `GET /review/queue` for the card |
| Topic mastery | A bar per topic of one document (picker when there are several), "Needs work" on weak topics, "Not studied" before any answer, a callout for weak topics with a button to the waiting practice quiz | dashboard `topics`, `practiceQuizzes` |
| Daily streak | Days in a row, a message, the last 14 days as squares (not in Figma; FR-22 asks for it) | dashboard `streak`, `activity` |
| Last quiz | The newest quiz: score or progress, Open/Continue | `GET /quizzes` (same cache as the Quizzes page) |
| Your documents | The 3 newest with status badges | `GET /documents` (same cache as the Documents page) |

With nothing uploaded, the page keeps its one clear next step (upload). With nothing due, the hero says "All done for today" (you reviewed today) or "Nothing to review today".

Mastery starts at 50% before any answer; a half-full bar for a topic you never studied would say something false, so such topics show "Not studied" and an empty bar.

### 6.2 Loading the review queue early

The hero's card stack shows the first card of the actual queue. That costs a second request, which also pays for itself: the queue is then in TanStack Query's cache, and "Start review" opens `/review` on card 1 with no loading state (the browser test checks this). The dashboard's counts and the queue come from the same server function (`ReviewService.queue`), so the hero's "3 cards" and the session's "Card 1 of 3" agree.

### 6.3 Keeping the numbers fresh: `markProgressOld`

A grade, a quiz answer and any card change all make the dashboard and the review queue out of date. They all call `hooks/mutations/mark-progress-old.ts`, which invalidates both with `refetchType: 'none'`: marked old, not fetched now (a review session must not refetch after every card). Whatever screen shows them next fetches them when it mounts.

Found in the browser test: Next 16 with `cacheComponents` keeps a page you leave alive in a hidden React `<Activity>`; coming back shows it again **with its state** (the document picker kept the document chosen before). Its queries still refresh when it shows again: effects stop while hidden and start again when visible, so the stale dashboard is fetched on return.

### 6.4 Small design-system additions

- `CardStack` takes an optional `preview` (topic, label, question, page). The default is still Figma's sample card (auth screens, the empty Today page, where it is an illustration); `null` shows only the ruled lines while the queue loads. A long question stops after three lines (`line-clamp-3`).
- `Button` variant `inverse-outline`: the second button on a dark panel, beside the white `inverse` one.
- The two columns use `items-start`: a CSS grid stretches every item to the row's height by default, which left the mastery panel with a large empty bottom.

### 6.5 Tests

Browser (headless Edge, real API, no model calls), 20/20: no documents -> the upload empty state; hero "3 cards to review today", "About 2 minutes", "1 of them is extra practice for Glycolysis"; the stack shows the first queued card ("Card 1 of 3"); Biology opens first (it holds the weak topic): "Glycolysis 30% Needs work", "Osmosis Not studied"; the callout links to the waiting practice quiz; the picker switches to Chemistry ("Acids 85%"); streak 2 with the two days before today filled; last quiz "0/2 answered, practice on Glycolysis"; both documents Ready with pages and topics; nothing wider than 375 px; Start review opens /review on card 1 at once; after grading all three, Today (by the sidebar, no reload) says "All done for today", streak 3 including today, Glycolysis 66% (no longer weak), Osmosis 65%, no callout.

## Step 7: checkpoint

The SRS checkpoint: answer one topic wrong over several days and see its cards come back more often, and new questions appear. Run as a script (`checkpoint-6.ts`, not in the repo): the whole app in one process with a clock it can move forward a day at a time, the real AI providers, a fresh upload of `Cellular_respiration.pdf`, its own queue prefix. Topic T (the one with the most excerpts) gets 8 hand-written cards: 6 always graded Forgot, 2 always Easy. Topic U gets 3 cards, always Good. Hand-written cards cost no tokens; only the topics call and the practice quizzes use the models.

### 7.1 Round 1: the loop worked, three problems did not

The weak topic's forgotten cards came back every day, U's went away for 6 days, extra cards appeared, and the model made a practice quiz on day 0 and on day 1, easy, from unused excerpts. But:

1. **Practising early pushed cards away.** T's two Easy cards, shown early as extra practice on days 2 and 3, went 6 -> 16 -> 45 days. SM-2 assumes every review happens on the due day; an early review fed to it as if on time multiplies the interval again. The more a student practised a weak topic, the longer its cards disappeared.
2. **The reference list was a topic.** 7 of the PDF's 18 chunks are its bibliography. The topics model made them a topic, and it was the biggest one, so the script picked it. Its practice quizzes asked for DOIs and publication years. The cards and quiz prompts already say "skip reference lists", but that cannot help when every excerpt the model gets is one.
3. **The wrong language.** Every topic of the English PDF came out in Norwegian ("Glykolyse", "Referanser"), and the second practice quiz followed the topic names into Norwegian. The chunks hold no Norwegian at all (checked in the database). The prompts said "the same language as the excerpts"; this was the second drift (Groq once wrote German topics in Phase 5).

### 7.2 The fixes

**Early reviews keep their schedule** (`sm2.ts` `schedule()`). A card not due until after the student's today:
- remembered (grade 3 or more): interval, ease, repetitions and due date stay as they were. The review is still saved and still moves the topic's mastery.
- forgotten: SM-2 as usual, back tomorrow. Forgetting is news whenever it happens.

"Today" is the student's day, so `POST /review/:cardId` now takes `?tz=` like the queue (the client sends the browser's zone; UTC when missing), checked by `TimeZones.check`. The result says `early: true` when the schedule stayed. Anki does the same for cards studied ahead in a filtered deck.

One test had to change: "the same card graded twice at once" used two Goods, and the second Good is now an early review that changes nothing, so it could no longer show a lost update. It now uses two Forgots: ease 2.5 -> 1.96 -> 1.42; a lost update would leave 1.96.

**Reference lists get no topic** (`src/ingestion/reference-list.ts`). Ingestion counts things that appear in citations and almost never in study text, per 1,000 characters: DOIs, ISBN/PMID/Bibcode/S2CID, "Retrieved"/"Archived from", links, "et al.", a year in brackets, "pp. 12". Measured on the 167 eval chunks before choosing the line:

| Chunks | Markers per 1,000 characters |
| --- | --- |
| Study text (73) | 0 to 2.1 |
| Reference lists (94) | 7 to 30 |

Nothing falls in between, so the line is 5 (and at least 3 markers, so a short note citing one source stays a note). Flagged chunks are left out of the topics call and saved with no topic. Cards and quizzes read a topic's chunks, so they never see them; search and chat still do ("who wrote the 2008 paper?" still finds them). No new column: the rule runs again whenever a document is processed. Documents processed before this keep their reference topic until they are processed again.

**English is named** (`src/generation/language.ts`). In English text, small words such as "the", "of", "and" and "is" make up about a third of all words (eval study chunks: 0.26 to 0.46); in Norwegian or German they are under a tenth. When the excerpts are clearly English (share at least 0.15, at least 30 words), the last line of the topics, cards and quiz prompts says "The excerpts above are in English. Write ... in English, even where a name or title above is in another language." Otherwise it keeps the general "same language as the excerpts" line. The limit: only English gets named.

### 7.3 Round 2

Same script, with the fixes (and `?tz=` on grades):

| Day | Queue | What happened |
| --- | --- | --- |
| 0 | 11 new | T's mastery falls to 0.5388 after 8 answers: weak. Practice quiz made |
| 1 | 11 due | Practice quiz answered (2/5 right); U goes to 6 days, T7/T8 (Easy) to 6 days; T's six Forgot cards back tomorrow. A second practice quiz (24 hours since the first) |
| 2 | T: 6 due + 2 extra | T7/T8 as extra practice: **6 days, kept** (was 16). Practice: "one waiting" |
| 3 | T: 6 due + 2 extra | Same: **6 days, kept** (was 45) |

- 7 of 18 chunks left without a topic; 5 English study topics ("Oxidative phosphorylation and ATP accounting", "Glycolysis pathway and energy yield", ...).
- Both practice quizzes: 5 questions, all easy (one below the default medium), all in English, all from T's own 3 excerpts.
- Read beside the excerpts: 8 of 10 clean (supported, right page). One flawed: "29 to 30" with wrong options "28 to 29" and "30 to 31" that overlap the right range, which the prompt already forbids. One debatable: "ATP synthase makes 1 ATP per 3 H+" is what page 6 says, but page 7 of the same notes revises it. The two quizzes repeat facts, because T has only 3 excerpts. These are question-quality limits of the model (Phase 5 measured 48/50), not of the loop.
- The document took 96 s to be ready (21 s in round 1). The script cannot show which provider answered (Nest's logger is silent in this setup); about two 45 s timeouts before a fallback fits Gemini's known timeouts, but that is not verified.

### 7.4 Tests

- Unit 162 (+10): `schedule()` (due today, early kept for grades 3 to 5, forgotten early resets, due at the first moment of tomorrow counts as early), `isReferenceList` (a reference list, study text with inline citations, a study chunk ending in a few references, a short note citing two sources), `languageReminder` (English, Norwegian, German, too few words).
- e2e 76 (+2): an early Easy keeps 13 days and the due date while an early Forgot resets to 1; `?tz=US/Eastern` on a grade is 400; a PDF with 4 study pages and 2 reference pages: the reference chunks have no topic but have embeddings. Three full runs in a row passed. The three runs before them each had one timing failure (two tests over the 5 s limit, one practice job that ran twice, likely a stalled job picked up again by another test file's worker); none came back in the next three runs, and the files pass alone.
- Browser, real API, desktop and 375 px: review 23/23 (new: the extra card graded Good in round 2 kept 13 days and its due date), Today 20/20.
