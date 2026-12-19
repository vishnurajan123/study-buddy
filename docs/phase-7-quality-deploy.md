# Phase 7: quality, deploy and showcase

Phase 7 gets Study Buddy ready to show to an employer: proof that one user can never reach another's data (NFR-9), screens that handle loading, errors and missing pages, every page usable on a 375 px phone (NFR-13), a production build, a demo account, and a short-lived deploy. One section per step.

Plan (approved 2026-12-19): 1 two-user security sweep, 2 error, not-found and loading screens, 3 375 px pass, 4 production build (Docker images, memory, env checks, logs, migrations, CI), 5 demo account, 6 deploy to a Railway trial, 7 README, 8 checkpoint (a new user signs up on the live URL, uploads a PDF and finishes a review session).

Why a short-lived deploy: the API runs two AI models in its own memory (embedding and reranking). Measured on 2026-12-19 on Windows, they peak at 1,556 to 1,686 MB (two runs) with ONNX Runtime's default memory pool, which rules out every free host with 512 MB. Without a payment card the only host found that fits is Railway's 30-day trial (1 GB per service, a one-time $5 of usage). The goal is a showcase, not a product, so the README carries the lasting part (diagram, demo GIF, measured numbers).

## Step 1: one user cannot reach another's data (NFR-9)

### 1.1 What was already there

Every service filters by the logged-in user: a document query has `WHERE documents.user_id = $me`, and things that belong to a document (topics, excerpts, cards, quizzes) are reached through a join to `documents` with the same filter. Each module's e2e file already tried a few calls as a second user. What was missing was one place that tries **every** route, so a new route with a forgotten filter cannot slip through.

### 1.2 `test/security.e2e-spec.ts`

User A gets one of everything, made through the real API: a pasted document (real chunking and embeddings, fake topics model), a card, a graded review, a quiz with one answered question. Then four tests:

1. **Every route has a line in the table.** Nest registers its routes in Express's router, so the test reads `app.getHttpAdapter().getInstance().router.stack` and compares the list with the table at the top of the file. Add a route without adding a line and this test fails, naming it. Each line says which kind the route is:
   - `foreign`: takes an id. B calls it with A's id and must get **404**.
   - `own`: takes no one else's id (lists, creating your own things, chat). B calls it and nothing of A's may appear in the answer.
   - `open`: needs no login on purpose (health, register, login).
2. **404 for every `foreign` route, and nothing of A's changed.** Before and after B's calls, the test takes a snapshot of everything A can see (document, topic, cards, excerpt, quiz) plus A's review row in the database. The two snapshots must be equal: a refused `PATCH` or `DELETE` that still changed something would show up here.
3. **No leaks in `own` routes.** B's document list, quiz list, review queue, dashboard and a chat question naming A's document id: the raw response (the chat stream too) must not contain any of A's ids or a phrase of A's notes.
4. **401 without a valid token.** Every route except the open ones, with no token, a forged token (A's token with a changed signature) and garbage.

**Why 404 and not 403.** 403 means "this exists, but not for you", which tells B that the id is real. 404 makes "someone else's" look exactly like "does not exist".

### 1.3 Proving the test can fail

A test that always passes proves nothing. For one run, the user filter was taken out of `selectTopics` (`src/topics/topic-queries.ts`). The sweep failed with `GET /api/topics/:id` answering B with A's topic. With the filter restored it passes again.

In React Native terms: this is like a test that renders every screen of a navigator from a list and fails when a new screen is registered without being added to the list.

## Step 2: error, not-found and loading screens

### 2.1 What was missing

Every page already had a skeleton while loading and showed an error message when a read failed. Three gaps:

- **No way out of an error.** A failed read showed a red message and nothing else. A failure that goes away (the API restarting, a 500) needed a browser reload.
- **"Not found" looked like a failure.** `/topics/<an old id>` showed the API's text `Topic not found` in the same red box, with no link anywhere.
- **No safety net for bugs.** A component that threw while rendering left a blank page: Next's own error screen in development, an empty page in production.

### 2.2 Two kinds of failed reads: `LoadError`

`src/components/shared/load-error.tsx` decides what the student sees when a query fails:

| The API answered | Meaning | Shown |
|---|---|---|
| 404 or 400 for an id in the URL | there is nothing to show (deleted, someone else's, a mistyped link) | `NotFoundPanel`: "This topic does not exist" and one link (Documents, Quizzes) |
| anything else (500, network error, timeout) | probably temporary | the message and **Try again**, which calls the query's `refetch()` |

`isNotFound(err)` in `services/api.ts` reads the status from axios. 400 counts too, because `/topics/not-an-id` is refused by the API's id check before any lookup.

"Try again" comes after the query client's own retries: `lib/query-client.ts` retries network errors and 5xx twice, never 4xx. The browser check below counted exactly 3 requests before the message appeared.

Pages using it: topic, study mode, quiz, review, Today, recent quizzes, the quiz topic picker, the topics dialog, both source viewers and the greeting. The documents table keeps its own message row and gained a Try again button.

### 2.3 Next's special files

- **`app/not-found.tsx`**: any URL that matches no page. It renders inside the root layout only, so it has no sidebar: a mistyped link should not look like a broken app page. (Logged-out visitors are sent to `/login` by `proxy.ts` before they get here.)
- **`app/(app)/error.tsx`**: a React **error boundary** around every logged-in page. When a page throws while rendering, this replaces the page and the sidebar stays. Its `retry()` renders the page again. In production Next does not send the real error text to the browser (it might contain secrets); it sends a `digest` id that matches the server log. In React Native terms: an `ErrorBoundary` around the screens of a stack navigator.
- **`app/global-error.tsx`**: the boundary for the root layout itself. It replaces the whole document, so it brings its own `<html>`, `<body>` and stylesheet.
- **`app/(app)/loading.tsx`**: Next wraps each page in `<Suspense>` with this as the fallback, so moving to a page that is not ready yet shows grey blocks at once instead of nothing.

Next 16.5 note: the error component's prop is now `retry` (re-fetch and re-render); the older `reset` only re-renders.

### 2.4 Checked in a browser

`errors-flow` (headless Edge, real API, a temporary user; server failures simulated by answering chosen `/api` requests with 500 through the browser's DevTools `Fetch` domain), 17/17:

- unknown topic id, malformed id, unknown topic in study mode, unknown quiz id: the not-found panel with its link, the sidebar still there, no Try again;
- an unknown URL: "This page does not exist", no sidebar; fits 375 px;
- Today with the dashboard answering 500: 3 requests, then the message and Try again; Try again loads Today once the API answers;
- documents list 500, then Try again; a topic that exists but answers 500 shows "Could not load the topic" (not "does not exist"), and Try again shows it.

A temporary page that throws while rendering showed `error.tsx` with the sidebar (the page was deleted afterwards). The Review (23/23) and Today (20/20) flows still pass.

## Step 3: every page at 375 px (NFR-13)

### 3.1 How it was checked

`mobile-sweep` (headless Edge at 375 x 812 with touch-style emulation, real API, a temporary user seeded straight into the database: a 12-page document with a long title, two topics, cards with and without a source, a reported card, a quiz with one answered question, one card due) opens every page and every dialog:

- logged out: login, register;
- Today, Documents (row menu, Rename, Delete, Topics, Paste notes), a topic page (Add a card, Edit card, the source behind a p.N tag), study mode (both sides), Quizzes, a quiz (before and after answering), Review (both sides), Ask (empty, after one real question, with the source panel open).

For each view two checks: the page must not scroll sideways (`scrollWidth <= 375`), and no visible element may stick out past the screen's edge unless a scrolling or clipping container holds it (the documents table scrolls inside its own box on purpose). Then a screenshot, read by eye: a check like this cannot see a button hidden under another one.

The same sweep at 1440 px guards against breaking the desktop layout while fixing the phone one.

### 3.2 What it found

| Problem | Cause | Fix |
|---|---|---|
| Today was 549 px wide | The page grid had no columns set on phones, so its one implicit column sized itself to its widest content (a long document title). Grid items do not shrink below their content unless told to. | `grid-cols-1`, which Tailwind writes as `repeat(1, minmax(0, 1fr))`: a column that may shrink to 0 and fills the width. The same guard went on the quiz topic picker's list. |
| Quizzes and Documents were missing from the phone nav | The links were one scrolling row; at 375 px the last two sat past the right edge, with nothing showing that the row scrolls. | Phones get five equal tabs, an icon over a short label ("Ask" for "Ask your notes"). Wide screens keep the Figma sidebar rows. Both labels are in the page; `display: none` hides one per screen size, and also keeps it from screen readers. |

The first fix is the web version of a React Native habit: in RN a `flex: 1` child already shrinks; on the web, flex and grid items start with `min-width: auto` (never narrower than their content), so `min-w-0` or `minmax(0, 1fr)` is needed wherever long text sits inside.

A test-only note: opening a dialog in the same instant another one is closed can fail, because `<dialog>`'s close event (which resets the page's state) arrives a moment after `close()`. A person cannot click that fast; the sweep waits 300 ms.

Results: 45/45 at 375 px, 45/45 at 1440 px; the Review, Today and error flows still pass.
