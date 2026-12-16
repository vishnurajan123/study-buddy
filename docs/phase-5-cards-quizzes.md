# Phase 5: flashcards and quizzes (walkthrough)

Phase 5 turns each topic of your notes into flashcards and quizzes. Every card and every question names the page it came from, and anything the language model gets wrong (a page that is not in the excerpt, an answer index that does not exist, broken JSON) is dropped before it reaches the screen (NFR-7).

It is built in six steps, each a separate commit (plan approved 2026-12-15):

1. **Reliable topics**: the topics prompt fits the free tiers; "Find topics" for documents that got none. *Done.*
2. **Schema**: tables `cards`, `quizzes`, `questions`, `answers`; shared Zod schemas in `core`. *Done.*
3. **Card generation and the cards API** (FR-15, FR-16). *Done.*
4. **Cards UI**: card list per topic (add, edit, delete, report) and a study mode that flips cards. *Done.*
5. **Quizzes** (FR-17, FR-18): generate, answer one question at a time, instant grading with an explanation and the source page. *Done.*
6. **Checkpoint**: 45 of 50 sampled questions answerable from their cited page (NFR-1); malformed AI output never reaches the UI.

Decisions taken with the plan:

- Cards and quizzes come from **Groq first** (Gemini, then OpenRouter, as fallbacks), like chat. Gemini's free tier allows 20 requests a day; one document's cards alone could use that up. Topics keep Gemini first.
- Cards are made **on demand, per topic** (you click "Make cards"), not for every topic after upload: that would spend the free quota on topics you may never study.
- "Make flashcards from this" under a chat answer is **left out**: a card belongs to a topic, and a chat answer can span several.
- The grade buttons of the Figma review screen (Forgot, Hard, Good, Easy) belong to Phase 6, spaced review.


## Step 1: reliable topics

### 1.1 Why this came first

Cards are made per topic (FR-15) and quizzes are generated for chosen topics (FR-17). A document without topics gets neither. At the end of Phase 4, two of the three evaluation PDFs (27 and 31 pages) had **no topics**:

- Gemini's free tier was out for the day (20 requests).
- Groq refused the prompt itself: `413 Request too large ... tokens per minute (TPM): Limit 8000, Requested 11067`. Groq's free tier counts every request against 8,000 tokens a minute, and a single request bigger than that is refused outright, not delayed.
- OpenRouter's free model timed out.

So the problem was not bad luck with quotas: one fallback could never have worked for any document over about 20 pages.

### 1.2 A fixed budget for the prompt

The topics prompt lists every chunk as a short preview, `[3] (p. 4-5) The Krebs cycle ...`. Before, each preview was up to 400 characters, so the prompt grew with the document: 33,618 characters for Photosynthesis (82 chunks).

How many tokens is that? Measured, not guessed: Cellular respiration's prompt was 7,748 characters and Groq reported 2,528 input tokens, so about **3 characters per token** for this kind of text. 33,618 characters is about 11,000 tokens: refused.

Now the prompt has a **budget of 15,000 characters** (about 5,000 tokens), whatever the length of the document (`server/src/topics/grouping.ts`):

- Short documents keep 400-character previews.
- Longer ones get shorter previews: the budget divided by the number of chunks (Photosynthesis: about 160 characters each).
- Below 120 characters a preview says too little to name its topic. From there on (above about 107 chunks, roughly 45 pages) the prompt shows an **evenly spaced sample** of 107 chunks: `excerptsToShow()`.

A chunk left out of the sample still gets a topic. The model never assigned chunks on its own anyway: `assignChunks()` gives each chunk the topic closest to it by embedding (Phase 3 step 4), and chunks no topic listed can go to any topic. Because the model now sees excerpts numbered 1 to 107 that are not chunks 1 to 107, `topicPrompt()` also returns `shown`, the map from excerpt number back to chunk, and `cleanGrouping()` uses it.

Measured with the real models afterwards (nothing saved):

| Document | Chunks | Prompt before | Prompt now | Groq input tokens | Topics |
| --- | --- | --- | --- | --- | --- |
| Entropy | 67 | 27,899 chars | 14,210 chars | 4,889 | 7 |
| Photosynthesis | 82 | 33,618 chars | 14,072 chars | 5,046 | 10 |

Gemini timed out on one and was overloaded (503) on the other; Groq answered both times as the fallback. The topics read sensibly ("Carnot cycle, Clausius equality and the second law", "Calvin cycle and carbon metabolism"). One weakness remains: Wikipedia's reference list becomes its own topic ("Historical research and references", 26 chunks), because to the model it is just more text.

### 1.3 "Find topics" for documents that got none

When every model fails, the document is still saved as ready, without topics (Phase 3 step 4): it can be searched, but not studied. Now the Topics column of such a document shows **Find topics**. A click calls `POST /api/documents/:id/topics`, which:

1. Locks the document row (`SELECT ... FOR UPDATE`) and checks it is ready, owned by you and has no topics. Otherwise: 404 (not yours, or does not exist) or 409 Conflict with a reason.
2. Sets the status back to `processing` and queues the normal processing job again.
3. Answers **202 Accepted**: the work is queued, not done. The page refetches the list, sees `processing`, and polls every 2 s until the topics are there.

Why rerun the whole job instead of only the topics call? Everything else then works for free: the status badge, polling, recovery after a crash, the row lock that makes delete-during-processing safe. Reading and embedding again take seconds; the topics call is the slow part either way.

Rerunning replaces the chunks, and new chunks have new ids. That is fine only while nothing points at the old ones. Cards and quizzes (steps 3 and 5) belong to topics, so a document without topics has none. This is the real reason for the "only without topics" rule (the 409): with topics, a rerun would delete the chunks your cards cite.

`queueAgain()` (`ingestion.queue.ts`) now does what start-up recovery did by hand: the job id is the document id, and BullMQ silently ignores `add()` for an id it still keeps, so a finished or failed job from the first run is removed first. Recovery and "Find topics" both use it.

### 1.4 Tests

- Unit (`grouping.spec.ts`): the prompt stays within the budget for 82, 107, 300 and 2,000 chunks; the sample is evenly spaced, starts at the first chunk, reaches the end, never repeats; excerpt numbers map back through the sample.
- e2e (`ingestion.e2e-spec.ts`): a processed PDF whose topics are deleted in the database (as if every model had failed) is ready with 0 topics; `POST /documents/:id/topics` answers 202 `processing`; after polling it has a topic with every chunk in it; a second request is 409; an unknown id is 404.
- Browser (headless Edge, real models): a document whose topics were removed shows "Find topics"; a click shows "Reading the text and finding topics…"; 9 topics appeared after 49 s without a reload; the database has every chunk in a topic. 6/6.


## Step 2: schema

### 2.1 What you get

Migration `0007_cards_quizzes.sql` (generated from `server/src/db/schema.ts`) adds four tables and one column. Nothing uses them yet; steps 3 and 5 do.

| Table | Holds | Belongs to |
| --- | --- | --- |
| `cards` | front, back, source page, the excerpt (`chunk_id`) it came from, `created_by` (`ai` or `user`), `reported` | a topic |
| `quizzes` | one quiz attempt | a user |
| `questions` | type (`mcq`, `true_false`), prompt, options (jsonb), correct option, explanation, source page, difficulty, excerpt | a quiz and a topic |
| `answers` | the chosen option, right or wrong, when | a question (once) and a user |

`topics.cards_status` (`none`, `generating`, `ready`, `failed`) says where a topic's cards are, because they are made on demand by a queued job (step 3).

And in `core`, the shapes both sides share: `cards.ts` and `quizzes.ts` (see 2.4).

### 2.2 Deletes follow the foreign keys

FR-7 says deleting a document deletes everything made from it. No code does that: the foreign keys do, with `ON DELETE CASCADE`. Deleting one document row starts a chain:

```
documents ─┬─> chunks
           └─> topics ─┬─> cards
                       └─> questions ──> answers
```

Two links are deliberately not cascades:

- `cards.chunk_id` and `questions.chunk_id` are `ON DELETE SET NULL`. The excerpt is where the [p.N] tag points. If it ever disappeared on its own, losing the link is better than losing the card.
- `quizzes` hang off the user, not a document. A quiz can mix topics from two documents; deleting one document removes only its questions. (An empty quiz stays in your history; deleting your account removes it.)

Every foreign key column has an index (SRS section 6). Without one, a cascade or `SET NULL` makes Postgres read the whole child table to find the rows that point at the deleted one. Drizzle does not add these for you: the first generated migration had no index on `questions.chunk_id`, so I removed that not-yet-applied migration and generated it again. Never do that with a migration that has been applied anywhere: write a new one instead.

### 2.3 Where this differs from the SRS, and why

- **No `quizzes.topic_ids` array, no `quizzes.score`.** Each question has a `topic_id` foreign key instead. An array of ids cannot have a foreign key, so it cannot cascade: deleting a document would leave ids pointing at nothing. And the score can be counted from `answers` at any time; a stored copy can only fall out of date. The rule: store facts, derive the rest.
- **`answers.question_id` is unique.** A quiz is taken once, so the database itself refuses a second answer (Postgres error `23505`, which `AllExceptionsFilter` already turns into 409). A check in code alone could lose a race between two clicks.
- **`answers.user_id`** duplicates the quiz's owner. It is kept because Phase 6 asks "this user's answers, newest first" for mastery (index `answers_user_id_idx` on `user_id, answered_at`).
- **`options` is `jsonb`**, a JSON value inside the row, not an options table. Four short strings always read and written together gain nothing from a table of their own. `$type<string[]>()` tells TypeScript what is inside; Postgres only knows "some JSON", so the server must check it before saving.
- **Ownership** of a card is found by joining up through topic and document to `documents.user_id`. No `user_id` copy on cards that could disagree.

### 2.4 Shared schemas in `core`

Each area has three kinds of schema, and they have different jobs:

1. **What the model must answer**: `cardGenerationSchema`, `quizGenerationSchema`. Sent to the model as JSON Schema (its "answer form"), then checked. They are **loose on purpose**, like `topicGroupingSchema`: a question with 5 options or an answer index of 9 is still valid JSON for the schema. One bad item must not fail the whole call; the server drops it in a cleaning step (step 3). Only a different *shape* fails the call, and that gets one retry, then is skipped and logged (SRS 8.3, NFR-7). Every item names its excerpt number *and* page, so the server can check the page really is in that excerpt.
2. **What the student sends**: `createCardSchema`, `updateCardSchema`, `createQuizSchema`, `submitAnswerSchema`. Strict: trimmed text, length limits, 1 to 5 different topics. The client's forms use the same schemas, so the messages match.
3. **What the API returns**: `cardSchema`, `quizSchema`, `quizQuestionSchema`, `answerResultSchema`. The client parses every response with them.

A quiz question reaches the browser **without** its answer: `quizQuestionSchema` has no `correctIndex` or `explanation`, only `answer`, which is null until you answer. If the answer were in the response, anyone could read it in the browser's network tab before choosing.

### 2.5 Tests

- Unit (`server/src/core-schemas.spec.ts`): the JSON Schema of the topics, cards and quiz answers is closed on every object and requires every key (Groq's strict mode refuses anything else; topics hit this in Phase 3). A wrong-but-well-shaped quiz answer passes the schema, a wrong shape does not. Card text is trimmed and length-checked; an empty edit is refused; a quiz takes 1 to 5 different topics.
- e2e (`ingestion.e2e-spec.ts`): deleting a document removes its chunks, cards, questions and answers, and keeps the quiz. A second answer to one question is refused by the database with `23505`.


## Step 3: card generation and the cards API

### 3.1 What you get

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/topics/:id` | One topic: pages, excerpt count, `cardsStatus`, `cardCount`, its document |
| POST | `/api/topics/:id/cards/generate` | Queues the topic's card job; **202** `{ cardsStatus: 'generating' }` |
| GET | `/api/cards?topicId=` | The topic's cards, oldest first |
| POST | `/api/cards` | Add your own card (201) |
| PATCH | `/api/cards/:id` | Edit either side; clears a report |
| DELETE | `/api/cards/:id` | Delete (204) |
| POST | `/api/cards/:id/report` | Mark a card wrong (FR-16) |

`GET /api/documents/:id` now gives every topic its `cardsStatus` and `cardCount` too. No UI yet: step 4 is the first user.

### 3.2 The flow

```
POST /topics/:id/cards/generate
  lock the topic row, check: yours? not generating? no AI cards yet?   409 / 404 otherwise
  cards_status = 'generating', add a job to the "cards" queue          202
                       │
CardGenerationProcessor (the worker, concurrency 1)
  CardGenerationService.generate(topicId)
    the topic's excerpts -> pickExcerpts (budget 12,000 chars)
    one call, model 'generate' (Groq -> Gemini -> OpenRouter)
      wrong shape? ask once more (AiOutputError)
    cleanCards: drop each bad card, log how many and why
    no card left? fail
    transaction: lock topic, insert cards, cards_status = 'ready'
  any error -> cards_status = 'failed'  (the student can ask again)
```

It is the same pattern as document processing (Phase 3): the request only checks and queues, the worker does the slow part, the status column tells the page what is going on, and `CardsRecovery` re-queues topics left `generating` when the app starts. The queue helper `addAgain()` (`src/queue/add-again.ts`) is now shared by both queues.

Two settings differ from the ingestion queue, on purpose:

- **One attempt, no retries.** A model call already retries and falls back across three providers. Running the whole job again would spend more free quota on the same "quota used up" error.
- **Concurrency 1.** Groq's free tier allows 8,000 tokens a minute; one topic's call uses up to about 5,000. Two at once would push the second to a slower fallback.

### 3.3 What the model reads

Unlike topics, cards need the **full text** of the excerpts: the server can only check a card against what the model saw. A topic's excerpts are sent whole, numbered, with their pages:

```
Topic: "Glycolysis Pathway and Regulation": ...
Document: "Cellular respiration"

[Excerpt 1] (pages 2-3)
membranes as well as the cost of moving pyruvate ...
```

The budget is 12,000 characters (about 4,000 tokens, leaving room for the answer within Groq's limit). A bigger topic gets an evenly spaced sample of whole excerpts (`pickExcerpts`), so cards cover the whole topic, not just its start. It asks for about 2 cards per excerpt, 3 to 12 (`cardCount`).

The instructions (`cardInstructions`) say what a good card is: one idea per card; a front that makes sense without the notes (no "according to the excerpt"); a back of 1 to 3 sentences from the excerpt only; no cards about reference lists, URLs or captions; no two cards asking the same thing; and the excerpt number and page for each.

### 3.4 Checking every card (NFR-7)

The schema check only proves the answer has the right *shape*. `cleanCards` then checks every card on its own and drops the bad ones:

| Rule | Why |
| --- | --- |
| The excerpt number exists | the model can invent "Excerpt 7" when there were 3 |
| The page is inside that excerpt's pages | a citation must point at text the model actually read |
| Both sides non-empty, front at most 300 characters, back at most 1,000 | the same limits as a card the student writes |
| No repeated front (ignoring case and punctuation) | models repeat themselves |
| At most the number asked for | |

It also removes page tags like `[p.4]` or `【p.4】` that models copy from chat style: the card shows its page itself. The worker log says how many cards were dropped and why, for example `dropped {"page not in excerpt":1,"duplicate":1}`.

What this cannot check: whether a card is *true to its excerpt*. That is what the checkpoint (step 6) measures by reading cards beside their pages.

### 3.5 Measured with the real model

A dry run on two Cellular respiration topics (nothing saved):

| Topic | Excerpts | Cards kept / answered | Time | Groq tokens in / out |
| --- | --- | --- | --- | --- |
| ATP Yield and Stoichiometry | 3 | 6 / 6 | 1.3 s | 1,943 / 602 |
| Pyruvate Dehydrogenase Complex | 1 | 3 / 3 | 0.8 s | 889 / 254 |

Reading each card beside its excerpt: all 9 are supported. One is badly worded ("How many copies of each enzyme does the PDC contain?" answered "multiple copies of three enzymes").

A limit to remember: an excerpt can span two pages (here pages 2-3), and the excerpt text has no page breaks in it, so the server can only check that the page is *within* the excerpt. Which of the two pages holds the answer is the model's guess. The checkpoint will show whether that costs accuracy (NFR-1 asks that the cited page answers the question).

### 3.6 Ownership without a user_id

A card has no `user_id` (step 2). Reads join up the chain `cards -> topics -> documents` and filter on `documents.user_id`. An UPDATE or DELETE cannot join in Drizzle, so it uses a subquery instead:

```sql
UPDATE cards SET ... WHERE id = $1
  AND topic_id IN (SELECT topics.id FROM topics JOIN documents ON ... WHERE documents.user_id = $2)
```

No row changed means "not yours or does not exist": 404 either way (NFR-9).

`requestGeneration` locks with `FOR UPDATE OF topics`: in a query that joins two tables, `OF` locks only the topic row, not the document.

### 3.7 Tests

- Unit (`src/cards/generation.spec.ts`): excerpt sampling stays within the budget and reaches the end of a topic; card count; prompt format; every drop rule; page tags removed.
- e2e (`test/cards.e2e-spec.ts`) with the fake `generate` model (`test/create-app.ts`), which answers one good card per excerpt plus a card citing page 999 and a repeat:
  - the job runs in the background; only the good cards are saved, each with an excerpt and a page inside it; the documents page shows the count; asking again is 409;
  - asking while a job runs is 409;
  - every provider failing marks the topic `failed`, and asking again is allowed;
  - a wrong shape is asked for once more (`MALFORMED-ONCE`: ready) and never saved (`MALFORMED-ALWAYS`: failed, no cards);
  - add (trimmed; empty side 400), report, edit (clears the report), delete; the student's own card does not block generating;
  - another user gets 404 on every route, and nothing changes.

The fake's failures are triggered by markers in the document's text, not by a switch in the test: the queue is shared through Redis, so **any** test file's app may run a job. A switch in one process does not reach another. Step 1's "Find topics" test used such a switch and became flaky as soon as this new test file added more workers; it now deletes the topics in the database instead.

## Step 4: cards UI

### 4.1 What you get

- **Documents > Topics**: every topic name is now a link, and the line under it adds the cards ("6 cards", "making cards…", "no cards yet").
- **`/topics/[id]`**, a topic's page: name, summary, where it comes from, then its cards. With no cards yet: "Make cards" (or "Try again" after a failure) and "Write one yourself". While the job runs, a "Making cards…" panel; the cards appear without a reload. Each card has its page tag (opens the excerpt), Edit, Report wrong card and Delete. A card you wrote says "Your card"; a reported one says "Reported as wrong" until you edit it.
- **`/topics/[id]/study`**, the study mode from the Figma "Review session" screen: one card at a time on a lined index card, question first. "Show answer" (or Space) turns it over; Previous / Next card (or the arrow keys) move. Reported cards are left out. The end screen offers "Study again". The grade buttons (Forgot, Hard, Good, Easy) are Phase 6.
- The sidebar keeps **Documents** highlighted on topic pages.

Files: `app/(app)/topics/[id]/page.tsx` and `.../study/page.tsx`; `components/topics/` (`topic-view.tsx`, `card-list.tsx`, `card-form-dialog.tsx`, `card-source-dialog.tsx`, `flashcard.tsx`, `study-session.tsx`); `services/cards.ts`; `hooks/queries/use-topic.ts`, `use-cards.ts`; `hooks/mutations/use-generate-cards.ts`, `use-create-card.ts`, `use-update-card.ts`, `use-delete-card.ts`, `use-report-card.ts` and their shared `refresh-cards.ts`. `toParagraphs` moved from the Ask page's source panel to `lib/to-paragraphs.ts`, since the card source dialog needs it too.

### 4.2 A route with a parameter, under Cache Components

`app/(app)/topics/[id]/page.tsx`: the folder name `[id]` makes the segment a parameter, like `topics/:id` in React Navigation's linking config. The page receives it as `params`, a **Promise**.

With `cacheComponents` on, Next prerenders every page at build time into a static shell. The topic id is not known then ("runtime data"), so it must be read inside `<Suspense>`: the build renders the fallback, and the topic fills in per request. The pattern from the Next docs:

```tsx
export default function TopicPage({ params }: PageProps<'/topics/[id]'>) {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse ..." />}>
      {params.then(({ id }) => <TopicView topicId={id} />)}
    </Suspense>
  );
}
```

`PageProps<'/topics/[id]'>` is generated by `next typegen` from the folder names, so a typo in the route is a type error.

The same rule caught the **sidebar**. `SidebarNav` calls `usePathname()` to highlight the current page, and on `/topics/<id>` the path is runtime data too, so it suspended outside any boundary. The dev server logged "Next.js encountered URL data `usePathname()` in a Client Component outside of `<Suspense>`" and the build would refuse it. Fix: `sidebar.tsx` wraps it in `<Suspense fallback={<NavList pathname={null} />}>`: the shell gets the same links with nothing highlighted, and the highlight arrives with the page. Pages without parameters (`/documents`) are unaffected; their path is known at build time.

### 4.3 Waiting for the job: polling

"Make cards" answers 202 at once; the cards come from the background job (step 3). `useTopic` sets `refetchInterval: 2000` while `cardsStatus` is `generating`, the same trick as the documents list while a document is processing. When the status changes, `topic-view.tsx` invalidates the cards query, so the list loads once, right after the job ends. You can leave the page; the job does not depend on it.

### 4.4 Mutations and the cache

Each write (add, edit, delete, report, generate) is one `useMutation` hook in its own file. They all end in `refreshCards()`, which invalidates three keys: the topic's cards, the topic (status and count), and `['documents']` (the card count in the topics dialog). Invalidating marks them stale and refetches the ones on screen; nothing is copied into `useState`.

The add/edit dialog validates with the `core` schemas (`createCardSchema.pick({ front, back })`), so the browser shows the same messages the API would send back.

### 4.5 The flip

Both sides sit in the same grid cell, one on top of the other. The wrapper has `perspective-[1600px]` (how far away the viewer is, so the turn looks 3D) and `transform-3d` (children keep their own 3D position); the card turns with `rotate-y-180`; each side has `backface-hidden`, so you never see a side from behind. In React Native this is `Animated` with `rotateY` and `backfaceVisibility: 'hidden'`; here the browser animates a CSS `transition`.

The side facing away still exists in the page, so it gets **`inert`**: no focus, no clicks, and hidden from screen readers. Without it, Tab would land on the answer side's "Edit" while you are still reading the question.

Each card is rendered with `key={card.id}`. React then mounts a fresh `Flashcard` for the next card, so it starts on its question side without first animating back.

### 4.6 The study session

- **The deck is fixed when the session starts**: a list of card ids, reported cards left out. Reporting a card halfway through does not shift what is ahead; the cards themselves are read from the cache by id, so an edit shows at once, and a deleted card drops out.
- **Keys**: Space turns, ← / → move. The listener ignores keys while a dialog is open, while typing, and when the focus is on a button or link (Space already presses those; turning as well would turn twice).
- **Progress** is a real `<progress>` element (screen readers announce it), restyled through its pseudo-elements. The "Making cards…" panel is an `<output>`, which has the `status` role built in. oxlint's `prefer-tag-over-role` asked for both.
- **The red margin rule** is a 1.5 px line element, not a border: browsers round border widths down to whole device pixels, so `border-b-[1.5px]` drew 1 px.
- On phones the card's footer shows only the flag icon for "Report wrong card" (the words stay for screen readers, `sr-only sm:not-sr-only`), as in the Figma mobile card.

### 4.7 Checked

- Typecheck, lint and production build pass; server unit tests 95/95.
- Browser (headless Edge, a temporary user, the real API and Groq), 25/25: topic links from the Documents dialog; "Make cards" shows the panel and the cards appear without a reload (2 s for a 2-excerpt topic); every card has a page tag and the tag opens the excerpt; an empty card is refused with the schema message; add, edit, report (also checked in the database), delete; "Study" counts without the reported card; the study page starts on the question side with the answer side inert; Space turns, → moves and resets to the question; the end screen; no sideways scrolling at 375 px on either page. No console errors on either page.

## Step 5: quizzes

### 5.1 What you get

- **`/quizzes`** (the sidebar's Quizzes link now works): choose a document, tick 1 to 5 of its topics (the ticks stay when you switch documents, so one quiz can mix documents), "Make quiz". Below it, your recent quizzes with their score or progress ("Continue" / "See results").
- **`/quizzes/[id]`**, the Figma "05 Quiz" screen: one question at a time. Choosing an option grades it at once (FR-18): the right option turns green with a ✓, a wrong choice red with a ✗, then "Why it's …" with the explanation and the page tag, which opens the excerpt. The header shows "4 of 6 correct" and one dot per question (green, red, grey; the current one is longer); the dots jump to a question. At the end: the score, how each topic went, "Study this topic" for topics with a mistake.
- **"Quiz me"** on a topic page: a quiz on that topic alone.
- Answers are saved, so a reload continues where you were.

Server: `src/quizzes/` (`generation.ts` + spec, `quizzes.service.ts`, `quizzes.controller.ts`, `quizzes.module.ts`). Routes: `POST /quizzes` (201, the new quiz), `GET /quizzes` (the 20 newest, with counts), `GET /quizzes/:id`, `POST /quizzes/:id/answers` (201, the grade). Client: `app/(app)/quizzes/`, `components/quizzes/`, `services/quizzes.ts`, `use-quiz(zes).ts`, `use-create-quiz.ts`, `use-submit-answer.ts`. The source dialog moved to `components/shared/source-dialog.tsx`, since cards and quizzes both use it.

### 5.2 Made in the request, not in a queue

Cards are made by a background job (step 3) because the student may leave the page. A quiz is different: the student is waiting on the screen for it, and Groq writes one in 2 to 7 s. So `POST /quizzes` calls the model and answers with the finished quiz. No status column, no polling: the quiz either exists with its questions, or the request failed and nothing was saved.

One limit shaped this: **Next's proxy gives up on a forwarded request after 30 s** (`proxyTimeout`, default 30,000 ms in `next/dist/server/lib/router-utils/proxy-request.js`). Our `proxy.ts` forwards `/api/*` that way. So the service gives the model call one deadline of 25 s for both tries (`AbortSignal.timeout(QUIZ_TIMEOUT_MS)`, passed as `abortSignal`). After that the student gets a clear 503 ("Could not make a quiz right now. Try again in a minute.") instead of a dropped connection. Measured: with Groq's minute budget used up, the third quiz in a row answered 503 at 25.0 s.

### 5.3 The answer stays on the server until you answer

`GET /quizzes/:id` sends each question **without** `correctIndex` and `explanation` (`quizQuestionSchema` has no such fields; `answer` is null). The browser test checks the raw response text for them. `POST /quizzes/:id/answers` first saves your choice, then returns the grade. `answers.question_id` is unique, and the insert uses `ON CONFLICT DO NOTHING`: a second answer (another tab, a double click) inserts nothing and gets 409 "This question has already been answered."

In the client, `useSubmitAnswer` writes the grade straight into the cached quiz (`setQueryData`), so the colours change without fetching the quiz again. `useCreateQuiz` does the same with the new quiz before navigating to it, so the quiz page has nothing to load. (In React Native terms: like updating your store with the server's reply instead of reloading the screen.)

### 5.4 Checking every question (NFR-7)

`cleanQuestions` (generation.ts) drops a question when:

| Rule | Why |
| --- | --- |
| it names an excerpt that was not in the prompt, or a page outside that excerpt | the page tag must open text that holds the answer |
| an MCQ does not have exactly 4 different, non-empty options, or has "all / none of the above" | a broken or ambiguous question |
| a true/false is not exactly True and False (any case or order; stored as `["True", "False"]`) | the UI relies on the order |
| the answer index points at no option | it would grade every choice wrong |
| empty or over-long text, a repeat, more than asked for | |

Then the MCQ options are **shuffled** (Fisher-Yates). Models tend to put the right answer in the same place, usually first, and a student soon learns to pick that position without reading. After shuffling, the position means nothing. The unit test checks the index still points at the right text.

Each chosen topic gets an equal share of the 12,000-character excerpt budget, so one big topic cannot push the others out. The model is asked for up to 10 questions, 3 per excerpt, at least 4.

### 5.5 Measured with the real model, and what changed because of it

The first dry run (Groq, reasoning effort `low`, 9 questions from 2 topics) read beside the excerpts: 7 sound, 2 defective. One asked for an estimate the notes give as "29 to 30" and offered both 29 and 30. The other asked for a "net" figure the notes never give, and its explanation argued with itself ("…net of two, but the question asks for…, which is four").

Two prompt rules were added (one right option; no range overlap; no "net"/"total" the excerpt does not give). Still with `low`, the "net" question came back. So the `generate` model (cards and quizzes) now runs gpt-oss with **reasoning effort `medium`** (`llm.models.ts`); chat stays on `low`, where someone waits for the first word. With `medium`, a rerun on the same document (a fresh upload, so its topics were grouped again) gave 8 of 8 sound questions, and a later run turned a range into non-overlapping range options ("27-29", "30-32", ...).

The cost: 7 s instead of 2 s, and about 3,000 tokens out instead of 1,100. With about 5,000 to 6,000 tokens per quiz, Groq's free 8,000 tokens a minute allow **about one quiz a minute**. That is acceptable for a study tool. Step 6 measures quality properly (NFR-1: 45 of 50).

The last fix: explanations said "The excerpt states…"; the student never sees "excerpts". The prompt now asks for "Your notes say…".

### 5.6 Tests

- Unit (`src/quizzes/generation.spec.ts`, 21 tests): fair excerpt shares per topic, the order of excerpts, question count, prompt format, every drop rule, true/false normalised, shuffling keeps the right answer.
- e2e (`test/quizzes.e2e-spec.ts`) with the fake `generate` model, which answers 2 good questions per excerpt plus one of each kind of bad one:
  - only the good questions are saved, each with a page inside its excerpt; the response has no answers in it;
  - grading: right and wrong, the reveal, once only (409), options that do not exist (400), a reload shows the answered ones, the list counts from the answers;
  - a wrong shape is asked for once more; a wrong shape twice, or every provider failing, is 503 with nothing saved;
  - bad requests (no topics, a repeat, 6 topics) are 400; another user gets 404 everywhere.
- The fake's failure marker is now `FAIL-GENERATE` (was `FAIL-CARDS`): it fails cards and quizzes alike.
- Browser (headless Edge, a temporary user, the real API and Groq), 23/23: topic choice (5 at most), the quiz opens in 5.4 s, no answers in what the browser can read, focus on the question, instant grading, the page tag, 10 answers saved, the score screen matches the database, a reload keeps it, the list, no sideways scrolling at 375 px, "Quiz me" from a topic page, no console errors.

## Step 6: checkpoint

Three checks from the plan: NFR-1 (at least 45 of 50 generated questions answerable from the page they cite), NFR-7 (no malformed model output reaches the API), and the browser flows at desktop and 375 px. The first NFR-1 run failed, and fixing it changed how cards and questions get their page.

### 6.1 How NFR-1 is measured

- A temporary user uploads the 3 eval PDFs (`server/eval/documents/`) through the real API and makes quizzes on pairs of topics, about one a minute (Groq's free tier).
- A script stores every question with the **text of its cited page, extracted straight from the PDF** (not from our chunks, so our own chunking cannot hide a mistake).
- 50 questions are drawn with a fixed seed.
- Two reviewers (separate AI agents, each without the other's answers) grade all 50 against one rubric: the cited page alone holds the answer, the marked answer is right, exactly one option is defensible, the question makes sense on its own. Disagreements are read by hand.

### 6.2 Round 1: 39 of 50, failed

Both reviewers failed the same 11 questions:

| Why | Count |
| --- | --- |
| The fact is on the page next to the cited one | 7 |
| Two options are right (J/K and the same unit in base units; two ranges the page both gives) | 3 |
| Asks for a number the page does not give alone ("enzymes" where it says "enzymes and co-enzymes") | 1 |

The wrong pages were confirmed by searching the PDF itself. The cause was ours, not the model's: an excerpt often spans two pages (`page_start` 4, `page_end` 5), but its text shows no page break, so the model **guessed** the page and the server only checked that the guess was inside the excerpt's range.

### 6.3 The fix: the server finds the page from a quote

Instead of trusting the model's page number:

1. **Page breaks are stored.** The chunker already knows the page of every word. It now also records where in the chunk's text each next page starts: `chunks.page_breaks integer[]` (migration 0008). A chunk with text from pages 4 and 5 might store `[1830]`: page 5 starts at character 1,830.
2. **The model quotes its source.** Every card and question now has a `quote` field: 5 to 25 words copied from the excerpt.
3. **The server looks the quote up** (`src/generation/locate-quote.ts`) and counts the page breaks before it: that is the page. If the quote is not in the excerpt, the card or question is dropped, because nothing shows it came from the notes.

Matching is forgiving about things that are not content: case, spaces and line breaks, the many kinds of dash and quotation mark (models write U+2011, a non-breaking hyphen), and end punctuation. The first version demanded the whole quote and dropped 12 of 50 questions. Their quotes were faithful but edited at the edges: the model added ", generating heat" at the end, began with "CAM plants fix" where the notes say "and fix", or skipped words with "...". So now the **longest part copied word for word must cover at least 60% of the quote's words** (and 15 characters), and "..." splits a quote into parts. That dropped 5 of 49, almost all of them formulas ("dU = T dS - p dV") that the PDF text spells differently.

Excerpts made before migration 0008 have no page breaks; for them the model's page is kept if it is inside the excerpt, as before. A document gets page breaks when it is processed again (a new upload).

Two prompt rules came from the other 4 failures: no wrong option may be the right answer in other words, units or notation; and when the excerpt gives two figures for the same thing, do not ask for that figure.

RN comparison: it is like not trusting a scroll position the client reports, and computing it on the server from the item's id instead.

### 6.4 A hidden limit: 3,072 output tokens

Round 3's quizzes came back with 1 to 6 questions instead of 10. The log showed why: 6 of 9 calls used **exactly 3,072 output tokens**, so the answer was cut off. Nothing in our code or the AI libraries sets that number; Groq applies it when the request names no maximum. With reasoning `medium` plus the new quotes, a quiz needs a little more. The `generate` calls now pass `maxOutputTokens: 6000` (`GENERATE_MAX_OUTPUT_TOKENS` in `llm.models.ts`); the next quiz used 3,128 tokens and kept 10 of 10.

Lesson: when a model's output is shorter than asked, check whether it hit a token limit before blaming the prompt.

### 6.5 Round 3: 48 of 50, passed

54 questions from fresh uploads (so every excerpt has page breaks), 50 sampled, two new reviewers. Both passed 48 and failed the same 2; neither found a question citing the wrong page.

- A true/false stated "the maximum is 28-30 ATP" as a fact; the page says "likely maximum" and also gives 30-32.
- "Which is spontaneous at high temperatures?" had a second option that is spontaneous at all temperatures.

Both are wording, not grounding. One pass is lenient: the page gives a range (450,000 to 800,000) and the answer 600,000 is the only option inside it. Even counted as a fail, 47 of 50 is above the target.

About the sample: 44 of the 54 questions were made while the output limit still cut some answers short. The cut changed how many questions a quiz got, not how each was written (same prompt, same quote check).

### 6.6 NFR-7 and the browser

- NFR-7: e2e tests feed malformed output from the fake model: the wrong shape (asked once more, then given up), **broken JSON** (new: a cut-off answer), out-of-range answers, quotes that are not in the notes (cited as page 999), excerpts that do not exist, providers failing (unit tests cover a page outside an excerpt without page breaks). A quiz answers 503 with nothing saved; a cards job ends `failed` with no cards.
- Browser (headless Edge, real API and Groq): cards 25/25 and quizzes 23/23, desktop and 375 px. The first quiz run failed only because Groq's per-minute token limit was used up by the checkpoint's own quizzes (429, then Gemini out of quota, then the 25 s deadline); the rerun passed.

### 6.7 Also fixed

- Groq once named all topics of an English document in German. Every prompt that makes topics, cards or quizzes now ends with "Write every name, summary, question and answer in the same language as the excerpts above." The rule is placed at the end on purpose: Phase 4 showed that models follow instructions after the content better than ones in the system prompt.
- Each card or quiz log line says how many pages were corrected from the quote, and lists the quotes that were not found.
