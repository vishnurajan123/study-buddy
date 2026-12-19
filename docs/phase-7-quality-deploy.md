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
