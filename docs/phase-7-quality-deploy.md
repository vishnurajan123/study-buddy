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

## Step 4: production build

A deploy runs the app as **images**: a frozen copy of the code, its dependencies and its runtime, built once and started anywhere. In RN terms the image is the signed release build (an `.aab`), and the container is that build installed and running on a device. The host (Railway, step 6) only needs the images and the environment variables.

### 4.1 What was added

| Piece | File | Why |
|---|---|---|
| API image | `Dockerfile.api` | Bun runs the TypeScript directly, so there is no build step: install the server's and core's dependencies without dev tools, download both models **into the image** (`bun run models:download`), copy the code. Starts with `bun src/db/migrate.ts && exec bun src/main.ts`, as user `bun`, not root. 1.0 GB, about 130 MB of it the models |
| Web image | `Dockerfile.web` | Two stages: Bun installs and runs `next build` with `output: 'standalone'`, then only `.next/standalone` (a `server.js` plus the few `node_modules` files the pages use), `.next/static` and `public` go into a plain Node image. 268 MB |
| What never enters an image | `.dockerignore` | `.env` files first (a container gets its settings from the host, never from a file baked into the image), then `node_modules`, local models and uploads, tests, docs |
| Run-time API address | `client/src/lib/config.ts` | `NEXT_PUBLIC_*` variables are written into the code when Next builds, so the image would keep the build machine's value. `API_URL` is read when the server runs; `NEXT_PUBLIC_API_URL` stays as the fallback for `client/.env` |
| Start-up check of the environment | `server/src/config/env.ts` | A Zod schema passed to `ConfigModule.forRoot({ validationSchema })`. A missing `JWT_SECRET`, a 20-character one, a `mysql://` URL or no model key at all stops the app at once with a message naming the variable (never its value), instead of a 500 on the first login. Unit-tested in `env.spec.ts` |
| JSON logs | `server/src/main.ts` | `LOG_FORMAT=json` (set in the image) makes Nest's `ConsoleLogger` print one JSON object per line: a host's log viewer can filter by level or field. Locally the coloured text stays |
| Migrations on deploy | `server/src/db/migrate.ts` | `drizzle-kit` is a dev tool and not in the image. drizzle-orm's own migrator applies the same `drizzle/` folder and records it in the same table, so dev and deploy agree on what ran. A failing migration rolls back and the API does not start |
| Local copy of production | `docker-compose.prod.yml` | Both images, a fresh Postgres and Redis, and the API held to **1 GB and 2 CPUs**, what one Railway trial service gets. Site on http://localhost:3100. Its own project name and volumes: it never touches dev data |
| CI | `.github/workflows/ci.yml` | Adds the client build, an e2e job with Postgres + Redis as service containers (a fresh random `JWT_SECRET` per run, models cached between runs) and a job that builds both images. Not run yet: the repository has no GitHub remote |

### 4.2 Fitting two AI models in 1 GB

All measured on 2026-12-19 in the API container (Linux, 1 GB, 2 CPUs) unless it says "laptop". Memory is the process's own (anonymous) memory, sampled every second: Docker's "peak" number also counts file cache, which the kernel drops when it needs room, so it fills up to any limit and says little.

Five findings, in the order they came up:

1. **The memory arena.** ONNX Runtime (the C++ engine under transformers.js) keeps memory from one model run for the next. Faster, but it only grows: the two models peaked at 1,556 MB on the laptop with it, 495 MB without. Search quality is the same either way (eval run both ways). Off by default (`session-options.ts`); `ONNX_MEMORY_ARENA=on` brings it back for a machine with room. With the arena on, the container used all of its 1 GB and the second chat answer took 15.6 s.

2. **Threads.** ONNX Runtime starts one thread per CPU it sees, and inside a container it sees the host's 16, not the 2 it may use. The 16 threads then wait for CPU time in turn: reranking 10 excerpts took **31 s**. With 2 threads, 2.6 s. `availableParallelism()` reads the container's limit, so the thread count is set from it, but only when it is lower than the machine's CPU count: on the laptop it counts 16 logical CPUs (two per core), and forcing 16 threads made the eval take minutes per question.

3. **Reranker batch size.** How many (question, excerpt) pairs go through the model in one run:

   | Batch | Peak memory | Time for 10 | Eval @5 | @1 | MRR |
   |---|---|---|---|---|---|
   | 8 (before) | 1,045 MB | 3.1 s | 28/30 | 27/30 | 0.91 |
   | 4 | 895 MB | 1.7 s | 28/30 | 26/30 | 0.89 |
   | 2 | 608 MB | 1.4 s | 28/30 | 25/30 | 0.88 |
   | 1 (now) | 594 MB | 2.0 s | 28/30 | 25/30 | 0.88 |

   Why the score depends on the batch at all: a `q8` model turns each step's numbers into 8-bit integers with a scale taken from the whole batch, padding included, so an excerpt scores slightly differently next to other excerpts. Batch 1 scores each excerpt on its own, the same way every time. Batch 8's two extra first places are partly that noise, and batch 8 alone does not fit. The top 5, which the answer is written from, finds the right page for the same 28 of 30 questions.

4. **Embedding batch size.** The memory problem that was left after the first three: a worst case of two PDFs processing at once while two chat questions came in reached **999 to 1,006 MB** (in the run checked, the container hit its limit 563 times and swapped about 100 MB). Measuring each stage alone showed the steady parts (app about 90 MB, embedding model about 60 MB, reranker about 380 MB once used) plus one embedding run of 16 chunks taking about 370 MB more while it runs. 48 chunks: batch 16 peaked at 596 MB in 13.5 s, batch 8 at 446 MB in 11.7 s, **batch 4 at 332 MB in 12.0 s**, so 4. New vectors differ very slightly (the same `q8` effect), so the eval was rerun after re-processing its PDFs: reranked results unchanged (@5 93%, @1 83%, MRR 0.88), vector search alone 87% at @5 (was 83%).

5. **One model run at a time** (`one-at-a-time.ts`). Without it, a chat reranking while a document embedded fought for the same 2 CPUs: the first word took about 20 s. A promise chain now lets one run go at a time, taken per embedding batch and per reranking call, so a question waits for at most one batch: 7.5 to 15 s under that worst case, instead of about 20.

Two things tried and dropped because the numbers did not move: `MALLOC_ARENA_MAX=2` (a glibc setting that often helps native libraries; 735 vs 763 MB) and `bun --smol` (a more eager garbage collector; 1,006 vs 999 MB). Processing one document at a time instead of two was also tried: 745 MB with one, 679 MB with two, so the original 2 stays.

**Result** (`docker-compose.prod.yml`, real models):

| | Before step 4 | Now |
|---|---|---|
| Worst case (two uploads + two chats at once) | over 1 GB (limit hit, swapping) | 679 MB, limit never hit, no swap |
| Chat, first word, nothing else running | 5.3 to 8.0 s (no CPU limit, batch 8) | 2.7 s for the first question (loads the reranker), then 1.7 and 1.8 s |
| Chat, first word, during two uploads | about 20 s | 7.5 and 15.4 s (two questions) |
| Upload of a 10-page PDF until ready | | 8.5 s when the topics model answers at once |

NFR-4 (first word within 3 s) holds when the API is not processing a document.

### 4.3 What the free models do to a demo

Not caused by this step, but seen while measuring and worth knowing before step 6:

- Gemini's free tier ran out of quota or timed out (45 s, twice) on most runs today. Topics wait for that before Groq is tried, so an upload can take 90 s instead of 9.
- Groq's free tier allows 8,000 tokens a minute; one chat answer uses about 2,500. A visitor asking four questions inside a minute gets a 429 from Groq, the fallback (Gemini) is slow, and Next's proxy gives up at 30 s: the fourth question fails with an error.
- When every model fails, a document is ready without topics (Photosynthesis once got 0 topics in a stress run): "Find topics" retries it.

### 4.4 Try it

```bash
docker compose -f docker-compose.prod.yml up -d --build     # first build ~5 min (dependencies, models)
# http://localhost:3100  (API health: http://localhost:3101/api/health)
docker compose -f docker-compose.prod.yml logs -f api       # JSON log lines
docker stats                                                # memory per container
docker compose -f docker-compose.prod.yml down              # add -v to delete its database too
```

It reads the API keys and `JWT_SECRET` from `server/.env`; the database and Redis addresses are replaced with the containers' own.

## Step 5: demo account

An employer opening the link should see the app working in one click, without signing up or waiting for a PDF to be processed. So the deploy carries a shared demo account with notes, cards and some history already in it.

### 5.1 One click, no password

The plan said "credentials on the login page". What was built is simpler and safer: a **Try the demo** button.

- `POST /api/auth/demo` (public) answers like a login, with a token for the account named by `DEMO_EMAIL`. 404 when there is none.
- The demo user is created with a random password that is thrown away. There is no demo password to configure, show, leak or change.
- `GET /api/auth/demo` says whether the demo exists. The login page asks at request time (`connection()` in `components/login/demo-offer.tsx`, inside `<Suspense>`). Without that, Next would ask once at build time, when no API is running, and never show the box.
- The button calls the `loginDemo` Server Action, which sets the same httpOnly cookie as a normal login. A secondary button: "Log in" stays the one primary button.

Anyone can get this token, on purpose. So the account must survive its visitors: the API refuses (403) to **delete or rename** the demo account's documents, with a message that says why and suggests creating an account (`src/demo/demo-account.ts`). Deleting a document removes its topics, cards and history, so that is the one action that could empty the demo for the next visitor. Cards can still be added, edited and reported, and new notes uploaded: that is the part worth trying.

### 5.2 The seed: `bun run demo:seed`

`src/demo/seed.ts` does nothing without `DEMO_EMAIL` or when the account exists (`--reset` deletes it and starts again). The API image runs it after the migrations and before the API, so a fresh deploy gets a demo on its first start. A failed seed removes the half-made account and the API starts anyway.

What it makes, all through the app's own services and the real models:

1. Two of the eval PDFs (Wikipedia, CC BY-SA 4.0): Cellular respiration and Photosynthesis, through the real pipeline (excerpts, embeddings, topics).
2. Flashcards for four topics (three from the first article, one from the second).
3. Five of the last six days of review (day 5 skipped, so the activity chart shows a gap and the streak is 4). One topic, the third, is the "weak" one: its cards are mostly graded Forgot.
4. Two days ago, a 10-question quiz on a strong topic and the weak one: right on the first, wrong on the second. Its mastery drops to 0.2, so the app asks for a practice quiz, which the seed waits for.

**How the past is made.** Spaced review is all about dates, and the services take "now" from the `Clock` (Phase 6). The seed runs in its own process (a Nest application context, like `bun run eval`) and replaces its own Clock's `now()` with "4 pm UTC, N days ago" for each simulated day. The running API is a different process, so its clock is never touched. It is the same trick the e2e tests use (`TestClock`), but without `@nestjs/testing`, which is a dev tool and not in the image.

**Free-tier pacing.** Groq allows 8,000 tokens a minute, and cards or a quiz use about 5,000. The seed waits 30 s between model calls. It took **240 s** in the container (1 GB, 2 CPUs) and never came near the memory limit. It runs before the API, not beside it, because two processes with the models loaded would not fit.

### 5.3 Checked

- e2e `test/demo.e2e-spec.ts`: not offered before the user exists, token without a password after, delete and rename 403 while pasting notes still works. The security sweep's route table has the two new public routes.
- A fresh production stack (`down -v`, then `up --build`) seeded in 240 s: 2 documents, 17 cards, reviews on 5 days, 6 cards due today, the weak topic at 20% with a practice quiz waiting.
- Browser through the web container, at 1440 and 375 px (13/13 each): the demo box on the login page, one click to Today (6 cards to review, 4-day streak, "Needs work" on the weak topic, the waiting practice quiz), the refused delete's message, Review opening with the due cards, nothing past the screen's edge.

To recreate the demo on a deployed API: delete the user and restart the service, or run `bun run demo:seed --reset` there.

## Step 6: deploy to Railway (runbook)

This step needs you: the Railway account, the CLI login and the API keys are yours, and Claude never sees the keys. Everything in the repo is ready; below is the exact setup. Railway facts were read from docs.railway.com on 2026-12-19 (links at the end); the ones the docs do not state are marked **unverified**: check them while deploying.

### 6.1 Decisions, from what the docs say

| Question | Answer | Why |
|---|---|---|
| Config files (`railway.json`)? | **No**: dashboard settings + one variable per service | Railway's "config as code" is deprecated; files stop being read on 2027-01-01 and new services cannot opt in. |
| Which Dockerfile? | Variable `RAILWAY_DOCKERFILE_PATH` = `Dockerfile.api` / `Dockerfile.web` | The documented way to use a Dockerfile not named `Dockerfile`. |
| What gets uploaded? | `railway up` from the repo root | It respects `.gitignore`, so `server/.env`, `node_modules` and `server/models` are not uploaded. `.dockerignore` keeps them out of the image too. |
| Postgres | Our own image, `pgvector/pgvector:pg19-trixie`, with a volume | Railway's Postgres includes pgvector, but its docs give no version, and search needs pgvector 0.8 or newer (`hnsw.iterative_scan`). The image we develop with is known to work. |
| Redis | Image `redis:7-alpine`, **no volume** | It only holds the job queues. After a restart the API re-queues unfinished documents. Saves a volume (the trial allows 3 per project, 0.5 GB each). |
| Private network | `<service>.railway.internal`, plain `http://` | New environments resolve to IPv4 and IPv6. The API and web both listen on `::` (both kinds); ioredis needs `?family=0` in the URL (tested locally). |
| Volume on the API | `/data`, plus `RAILWAY_RUN_UID=0` | Uploaded files live there. Railway's docs say images that run as a non-root user (ours: `bun`) have permission problems with volumes; `RAILWAY_RUN_UID=0` runs the container as root. |
| Public URL | Only the web service | The browser talks to the web service; its `proxy.ts` reaches the API over the private network. The API gets no public domain. |
| `PORT` | Set it yourself on both services | The docs do not say Railway sets it, so set it explicitly: the web's `API_URL` must match the API's port. |
| Health check | None | The first start runs the migrations and the demo seed (~4 minutes) before the API listens. A short health check would fail the deploy. |

**Before you start: GitHub verification.** A trial whose GitHub account Railway has not verified is a "Limited Trial" with "restricted outbound network access". The docs do not say which hosts are blocked. The API must reach Groq (and Gemini/OpenRouter if used), so verify at railway.com/verify first, or check the API log for failed model calls right after deploying.

### 6.2 Services and variables

Four services in one project (the trial allows 5). Create them in the dashboard (`+ New`): two "Docker Image" services and two empty services that `railway up` fills.

**`postgres`** (Docker Image `pgvector/pgvector:pg19-trixie`)

| Variable | Value |
|---|---|
| `POSTGRES_USER` | `studybuddy` |
| `POSTGRES_DB` | `studybuddy` |
| `POSTGRES_PASSWORD` | a long random value you make yourself (see below) |

Volume: mount at `/var/lib/postgresql`. No public domain.

**`redis`** (Docker Image `redis:7-alpine`): no variables, no volume, no domain.

**`api`** (empty service, deployed with `railway up`)

| Variable | Value |
|---|---|
| `RAILWAY_DOCKERFILE_PATH` | `Dockerfile.api` |
| `RAILWAY_RUN_UID` | `0` |
| `PORT` | `3001` |
| `DATABASE_URL` | `postgresql://studybuddy:${{postgres.POSTGRES_PASSWORD}}@postgres.railway.internal:5432/studybuddy` |
| `REDIS_URL` | `redis://redis.railway.internal:6379?family=0` |
| `JWT_SECRET` | another long random value (at least 32 characters; the API refuses to start with less) |
| `GROQ_API_KEY` | your key |
| `OPENROUTER_API_KEY` + `OPENROUTER_MODEL` | optional fallback |
| `GEMINI_API_KEY` | optional; see the note below |
| `DEMO_EMAIL` | `demo@studybuddy.local` (any address; it never gets mail) |
| `WEB_ORIGIN` | `https://<the web domain>` (after 6.3) |

Volume: mount at `/data`. No public domain.

**`web`** (empty service, deployed with `railway up`)

| Variable | Value |
|---|---|
| `RAILWAY_DOCKERFILE_PATH` | `Dockerfile.web` |
| `PORT` | `3000` |
| `API_URL` | `http://api.railway.internal:3001` |

Public domain: Networking, then "Generate Domain", target port 3000.

`${{postgres.POSTGRES_PASSWORD}}` is Railway's reference syntax (`${{service.VARIABLE}}`): the API's value follows the database's, and the password is typed once.

**Making the two random values.** In your own terminal (not with `!` here, which would put the value into this conversation):

```bash
bun -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Run it twice, and paste one into `POSTGRES_PASSWORD` and the other into `JWT_SECRET` in the dashboard.

**Gemini or not.** In today's measurements Gemini's free tier was out of quota or timed out (45 s, twice) on most runs, and topics wait for that before trying Groq: an upload took 90 s instead of 9. Without `GEMINI_API_KEY` the models list starts with Groq. Your call; the app works either way.

### 6.3 Deploy

```bash
# once
npm i -g @railway/cli        # or: bun add -g @railway/cli
railway login                # opens the browser
railway link                 # pick the project you created in the dashboard

# from the repo root, each time you deploy
railway up --service api --detach
railway up --service web --detach
```

The first API start runs the migrations, then the demo seed (about 4 minutes: two PDFs, cards, a quiz, with pauses for Groq's per-minute limit), then the API. Its log shows `[demo] ...` lines, then `API listening on port 3001`. The web service is ready in a minute; "Try the demo" appears on the login page once the seed is done.

**Unverified, check during the first deploy:**
- that `railway up` builds with the repo root as the Docker build context (both Dockerfiles copy `core/`, `server/` or `client/` from the root);
- that the volume at `/data` is writable with `RAILWAY_RUN_UID=0` (an upload in the app proves it);
- that the API reaches Groq (see the Limited Trial note in 6.1).

### 6.4 Checks after deploy

1. Open the web domain: the login page shows "Try the demo".
2. Try the demo: Today shows cards to review, the streak and a weak topic.
3. Ask a question on Ask your notes: an answer with page tags in about 2 to 3 s.
4. Log out, create your own account, upload a PDF: it reaches Ready (this proves the volume, the queue and the models).
5. API log in the dashboard: JSON lines, no `ERROR`.

### 6.5 Cost and lifetime

The trial is a one-time $5 of usage for 30 days; when either runs out, the services stop. Memory is charged at about $10 per GB-month (Railway's pricing page, checked 2026-12-19). Measured idle memory in the production containers: web 52 MB, Postgres 53 MB, Redis 7 MB, API 166 MB before its models are used and about 550 MB after.

- Low: (166 + 52 + 53 + 7) MB = 278 MB = 0.28 GB, times $10 = about $2.80 a month.
- High: (550 + 52 + 53 + 7) MB = 662 MB = 0.66 GB, times $10 = about $6.60 a month.

CPU (charged per vCPU-month) is close to zero when nobody uses the app, and volumes are cents. So $5 lasts roughly 3 weeks to the full 30 days. This is an estimate from local measurements, not a Railway bill: whether Railway counts the same memory the same way is unverified. When the showcase is over, delete the project in the dashboard. A trial's volumes are deleted 30 days after it ends anyway.

### 6.6 Sources (read 2026-12-19)

docs.railway.com: `/reference/config-as-code`, `/infrastructure-as-code`, `/guides/dockerfiles`, `/guides/monorepo`, `/reference/variables`, `/networking/private-networking/how-it-works`, `/networking/private-networking/library-configuration`, `/reference/volumes`, `/databases/postgresql`, `/databases/redis`, `/reference/pricing/plans`, `/pricing/free-plan`, `/networking/domains/working-with-domains`, `/guides/cli`, `/cli/up`, `/cli/service`, `/cli/run`.

### 6.7 What happened (2026-12-19)

Deployed from this machine with the Railway CLI (5.91.2) instead of the dashboard. The CLI can create image services (`railway add --service postgres --image ... --variables ...`), volumes (`railway volume add --mount-path ...` after `railway service <name>` links the service), variables, the domain (`railway domain --service web --port 3000`) and the uploads (`railway up --service api --ci`, which streams the build log and returns once deployed). You created the account, logged in, and typed the model keys into the dashboard.

**Live:** https://web-production-252bb66c.up.railway.app

Problems on the way, and what they teach:

- **A secret was printed.** `railway add --variables "POSTGRES_PASSWORD=..."` echoes every variable it sets, so the generated password appeared in the terminal output. Postgres had not stored any data yet (no volume attached), so the fix was simple: a new password through `railway variable set POSTGRES_PASSWORD --stdin` with all output discarded, then the volume, so the database initialised with the new one. `JWT_SECRET` went the same silent way from the start. Rule: secrets only through `--stdin`, never on a command line that a tool may echo.
- **Git Bash rewrote a path.** `--mount-path /var/lib/postgresql` reached the CLI as a Windows path (Git Bash converts arguments that look like Unix paths when it starts a Windows program), and Railway answered "Mount path must start with a /". `MSYS_NO_PATHCONV=1` before the command turns that off.
- **`railway volume --service X add` crashed the CLI** (a Rust panic). Linking the service first (`railway service postgres`), then `railway volume add --mount-path ...`, worked.

Checked live, through the public site:

| Check | Result |
|---|---|
| Build | Both images built on Railway, so the repo root is the build context (an open question in 6.3) |
| First API start | Migrations, then the demo seed in 218 s, then the API. Gemini failed during the seed (quota, then 503) and Groq answered: the trial's outbound network reaches Groq |
| Demo in a browser | Login box, Today (6 due, 4-day streak, weak topic at 20%, practice quiz waiting), refused delete, Review, a topic page, study mode, a quiz page: 18/19 (the miss was the script looking for a topic name from the local run) |
| New account | A 10-page PDF ready in 7.0 s with 7 topics: the `/data` volume is writable with `RAILWAY_RUN_UID=0` (the other open question) |
| Chat | First word in 3.3 s and 2.1 s; answers cite pages |
| Railway metrics | API 555 MB of 1,024 MB, peak 0.57 of 2 vCPU; volume 38 MB of 500 MB |

The web build logged `usePathname()` warnings for `/quizzes/[id]`, `/topics/[id]` and `/topics/[id]/study`. The build succeeded and all three pages work live, so they are left as they are.

A test account (`live-check-...@example.com`, one document) from the upload check stays in the live database; the app has no account deletion.

## Step 7: README for reviewers

The README was a setup guide; an employer opening the repo needs to see what the app does and why it can be trusted before they read how to run it. The new order: what it is and the live link, a demo GIF, what it does, screenshots, how it works (three Mermaid diagrams: the services, an upload, a question), "How it stays accurate" with the measured numbers and links to where each was measured, how it fits in 1 GB, live numbers, honest limits, the stack, links to every phase walkthrough, then the old setup half (First run, Docker, Commands).

Two things worth learning from it:

- **Mermaid diagrams are text.** GitHub draws a fenced ` ```mermaid ` block as a diagram, so the architecture lives in the README, changes in the same commit as the code, and needs no image editor. Labels with brackets or slashes must be quoted (`a["proxy.ts adds the token"]`).
- **Every number carries its source.** Each row of the results table links to the phase doc where it was measured. Before committing, a separate checker re-read the sources (the docs and the code, not the README) and compared every claim.

How the pictures were made: `docs/images/demo.gif` (22 frames, 0.7 MB) and the three screenshots were recorded from the live demo account with headless Edge driven over the Chrome DevTools Protocol, the same way as the browser tests: log in with "Try the demo", Today, ask a question and capture frames while the answer streams, open a page tag's source, flip a review card. Nothing was graded or answered, so the shared demo stays as seeded. The frames were turned into a GIF with `gifenc` (a small JavaScript GIF encoder: 256 colours per frame, which suits flat UI) in a scratch folder, not in the project. A practice-quiz frame was left out because its first question was ambiguous (1.5 vs 2.5 ATP per NADH depends on the shuttle), a known limit of generated questions (Phase 6 checkpoint: 8 of 10 clean).

The first-run steps also gained the one thing a newcomer would trip on: the API refuses to start without a model key, so the README now says to add `GROQ_API_KEY`.

## Step 8: checkpoint on the live URL

The SRS checkpoint: "a friend can sign up on the live URL, upload a PDF and complete a review session without your help". A script played that friend in a fresh browser, through the UI only (no API shortcuts): the register form, the hidden file input on Documents (`DOM.setFileInputFiles`, the same change event a real file picker fires), the topics dialog, "Make cards", then Review: Show answer, Good, until the round summary.

| Width | PDF | Ready | Cards | Review round | Whole journey |
| --- | --- | --- | --- | --- | --- |
| 1440 px | `Entropy.pdf` | 19 s after start | 6 cards, 3 s after "Make cards" | 6 graded, summary with topic mastery 94% | 34 s, 12/12 checks |
| 375 px | `Photosynthesis.pdf` | 20 s after start | 3 cards, 13 s | 3 graded, summary | 43 s, 12/12 checks |

The cards read correctly against the PDF (second law, Boltzmann formula, third law, each with its page). After the round, Today showed the new streak. No error screen appeared at any point.

Result: **passed** 2026-12-19. The one part a script can't play is "without your help": a real person who has never seen the app should still try it once. Each run left a `live-check-...@example.com` account in the live database, like the step 6 check.

Phase 7 is done.
