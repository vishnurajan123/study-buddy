# Study Buddy: every file and what it is for

A guide for someone coming from React Native. Terms are explained before they are used. Last updated 2026-12-09 (end of Phase 0 setup).

## 1. The big picture

The app has three parts, each in its own folder:

| Folder | What it is | React Native comparison |
| --- | --- | --- |
| `client/` | The website the student sees (Next.js) | Your RN app's screens |
| `server/` | The API: a program that answers HTTP requests and talks to the database (NestJS) | The backend your RN app called with `fetch` |
| `core/` | Code both of them share: data shapes and validation | A shared `types/` folder, but used by two apps |

The repo is a **workspace** (also called a monorepo): one repo, several packages, installed and run by **Bun**. Bun does the jobs of npm (installing packages) and Node (running JavaScript and TypeScript). The layout is the same as `D:\learning\helpdesk`.

What happens when the Today page loads:

```
Browser -> client (Next.js, :3000) -> GET /api/auth/me -> proxy.ts adds the token -> server (NestJS)
                                    <- {"id","email","createdAt"}  checked with the schema in core
```

## 2. Root folder: workspace-wide settings

| File | What it is for | Do you edit it? |
| --- | --- | --- |
| `package.json` | Marks the folder as a Bun workspace: `"workspaces": ["client","server","core"]` | Rarely |
| `bunfig.toml` | Bun settings. `linker = "hoisted"` puts every dependency in one `node_modules` at the root, like helpdesk | No |
| `bun.lock` | **Lockfile**: the exact version of every installed package, so every machine and CI installs the same thing. Bun writes it | Never by hand; commit it |
| `node_modules/` | Installed packages. Created by `bun install` | Never; not committed |
| `.gitignore` | Files git must not track: `node_modules`, `.next`, `.env` (secrets), caches, `server/storage/` (uploaded files) | Sometimes |
| `.gitattributes` | Makes git store files with Linux line endings (LF), so Windows CRLF does not create noisy diffs | No |
| `.editorconfig` | Tells your editor: 2-space indent, LF line endings, UTF-8 | No |
| `docker-compose.yml` | Starts **Postgres 19 with pgvector** (port 5433) and **Redis** (port 6379) in Docker: `docker compose up -d`. pgvector adds vector columns for the AI search (Phase 3); Redis is the store the job queue (BullMQ, Phase 3) needs. Data survives restarts in named volumes | When adding services |
| `.github/workflows/ci.yml` | **CI** (Continuous Integration): on every push to GitHub, a GitHub server installs, typechecks, lints, runs the unit tests and the client build; a second job runs the e2e tests against Postgres + Redis containers; a third builds both Docker images. Like EAS Build running checks | Occasionally |
| `Dockerfile.api` | Recipe for the **API image** (Phase 7): Bun, server + core dependencies without dev tools, both AI models downloaded at build time, runs migrations then the API as a non-root user. Build from the repo root | When the server's runtime needs change |
| `Dockerfile.web` | Recipe for the **web image**: builds Next.js with Bun, then copies only the "standalone" output into a small Node image. `API_URL` is read at run time | Rarely |
| `.dockerignore` | What `docker build` never sees: `.env` files (secrets), `node_modules`, local models and uploads, tests, docs | Rarely |
| `docker-compose.prod.yml` | The production images run locally, with the API held to 1 GB and 2 CPUs like the Railway trial: `docker compose -f docker-compose.prod.yml up -d --build`, site on :3100. Its own database, separate from dev | When testing a deploy |
| `README.md` | How to set up and run the project, for humans | Yes, as things change |
| `CLAUDE.md` | Project notes Claude reads at the start of each session | Yes, as things change |
| `docs/project-files.md` | This file | When files are added or removed |
| `docs/images/` | The README's pictures: `demo.gif` (the live demo account: Today, a streamed cited answer and its source, a review card) and `today.png`, `ask.png`, `review.png`. Recorded from the live site (Phase 7 step 7) | Only when the screens change a lot |
| `docs/sql/explain-review.sql` | A rerunnable EXPLAIN ANALYZE demo for Phase 6: generates 200,000 reviews in a transaction, compares query plans with and without the indexes, rolls back | No |
| `Study-Buddy-SRS-and-Implementation-Plan.md` | Your spec and 12-week plan | Yours |

## 3. `core/`: shared code

| File | What it is for |
| --- | --- |
| `core/package.json` | Names the package `core`. `"exports": {".": "./src/index.ts"}` means `import ... from 'core'` loads that file. Depends on `zod` |
| `core/tsconfig.json` | TypeScript settings. `noEmit` means "only type-check, never produce .js files": both apps read the `.ts` source directly, so there is no build step |
| `core/src/index.ts` | The front door. Everything shared is re-exported here; always import from `'core'`, never from a file inside it |
| `core/src/health.ts` | The first shared **Zod schema**, `healthResponseSchema` |
| `core/src/auth.ts` | `registerSchema`, `loginSchema` (bodies of register/login; email trimmed + lowercased, password 8 to 128 chars), `publicUserSchema` (a user without the password hash), `authResponseSchema` (`accessToken`, `expiresIn`, `user`) |
| `core/src/chat.ts` | Phase 4 (asking your notes): `chunkSourceSchema` (the text behind a citation), `chatRequestSchema` (body of `POST /api/chat`), `chatSourceSchema`, `notInNotesSchema`, `NOT_IN_NOTES_ANSWER`, `parseCitations()` (finds the [p.N] tags in an answer; used by server and client), `claimBefore()` + `sourceForCitation()` (which excerpt a tag opens when several cover the same page) |
| `core/src/cards.ts` | Phase 5 flashcards: `cardGenerationSchema` (what the language model must answer; loose on purpose, the server drops bad cards), `cardSchema` (a card as the API returns it), `createCardSchema` / `updateCardSchema` (what the student sends), limits |
| `core/src/review.ts` | Phase 6 spaced review: the grade buttons (`REVIEW_GRADES`), `timeZoneSchema` (with `TIME_ZONE_RENAMES`: the old zone names Chrome and Edge send, renamed to ones Postgres knows), the queue and the result of grading a card |
| `core/src/dashboard.ts` | Phase 6 Today page data: `dashboardSchema` (review counts, streak, activity, mastery per topic, practice quizzes) |
| `core/src/quizzes.ts` | Phase 5 quizzes: `quizGenerationSchema` (the model's answer), `createQuizSchema`, `submitAnswerSchema`, `quizSchema` / `quizQuestionSchema` (questions arrive without their right answer), `answerResultSchema` (what answering reveals) |
| `core/src/documents.ts` | Documents: limits (`DOCUMENT_MAX_BYTES` 20 MB, `PASTE_MAX_CHARS`), allowed extensions, `documentSchema` (a document as the API returns it), `pasteNotesSchema`, `renameDocumentSchema`, `uploadFieldsSchema`, `documentIdSchema` |

A Zod schema describes a data shape and can check data against it at runtime (you may know Zod from React Hook Form):

```ts
z.object({ status: z.literal('ok'), service: z.string(), time: z.string() })
```

The server uses its type (`HealthResponse`) to promise what it returns; the client uses the schema to check what actually arrived. One definition, so the two apps cannot drift apart.

`client` and `server` depend on it with `"core": "workspace:*"`, meaning "use the local folder, not something from the npm registry".

## 4. `server/`: the NestJS API

Four NestJS ideas first:

- **Module**: a box that groups related code. `AppModule` is the root box; later you add `AuthModule`, `DocumentsModule` and so on.
- **Controller**: maps URLs to functions. `@Get('health')` means "a GET request to `/health` calls this method".
- **Service**: where the real logic lives. Controllers stay thin and call services.
- **Dependency injection (DI)**: you never write `new AppService()`. You declare `constructor(private appService: AppService)` and Nest creates the service and passes it in. Like React Context, but for server classes.

The `@Something` lines are **decorators**: labels Nest reads to learn what each class or method is.

### Source code (you will edit these)

| File | What it is for |
| --- | --- |
| `src/main.ts` | **Entry point**, the first file that runs. Creates the app (JSON log lines when `LOG_FORMAT=json`, set in the Docker image), applies `configureApp`, listens on port 3001 |
| `src/app.setup.ts` | `configureApp(app)`: the validation pipe, the `/api` prefix, CORS for `localhost:3000`. Shared by `main.ts` and the e2e tests |
| `src/app.module.ts` | Root module. Imports `ConfigModule` (loads `server/.env`), `DbModule`, `UsersModule`, `AuthModule`, `StorageModule` (uploaded files on the local disk under `STORAGE_DIR`, default `server/storage`), `DocumentsModule`; registers the global error filter |
| `src/app.controller.ts` | Routes: `GET /api` returns the hello text, `GET /api/health` returns the health object. `@Public()`: no token needed |
| `src/app.service.ts` | The logic those routes call |
| `src/db/schema.ts` | **Drizzle** table definitions: `users`, `documents`, `chunks`, `topics`, and from Phase 5 `cards`, `quizzes`, `questions`, `answers`, from Phase 6 `card_reviews`, `reviews` and `topics.mastery`, with their enums and CHECK constraints. Deleting a document removes everything made from it through `ON DELETE CASCADE` foreign keys (diagram in [phase-5-cards-quizzes.md](phase-5-cards-quizzes.md) 2.2). Drizzle is the library that turns TypeScript into SQL |
| `src/db/db.module.ts` | Opens the database connection pool once; services get it with `@InjectDrizzle()`. Exports the `Database` type |
| `src/db/create.ts` | `bun run db:create`: creates the `studybuddy` database if it does not exist |
| `src/db/migrate.ts` | `bun run db:migrate:deploy`: applies new migrations with drizzle-orm's migrator (no dev tools needed). The Docker image runs it before the API starts |
| `src/demo/demo-account.ts` | The shared demo account: `demoEmail()` (from `DEMO_EMAIL`) and `assertNotDemo()` (403 when a visitor tries to delete or rename its documents) |
| `src/demo/seed.ts` | `bun run demo:seed [--reset]`: creates the demo account with two articles, cards, five days of review and a quiz, on a moved Clock in its own process. The API image runs it before the API |
| `src/config/env.ts` (+ `env.spec.ts`) | Zod schema of every environment variable; `ConfigModule` checks it at start-up, so a missing or malformed value stops the app with a message naming it (never its value) |
| `src/db/ping.ts` | `bun run db:ping`: connects to Postgres and prints its version, to prove `DATABASE_URL` is right |
| `src/users/users.module.ts`, `users.service.ts` | Find and create users in the database. `toPublicUser()` is the only user shape that leaves the server (no password hash) |
| `src/auth/auth.module.ts` | Sets up `@nestjs/authentication` (JWT signing with `JWT_SECRET`, password hashing, a **global guard**: every route needs a token unless `@Public()`) |
| `src/auth/auth.controller.ts` | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| `src/auth/auth.service.ts` | Register (hash the password, save, sign a token) and login (check the password, sign a token) |
| `src/auth/jwt-auth.provider.ts` | Checks `Authorization: Bearer <token>` and turns the token into the current user |
| `src/documents/documents.controller.ts` | `GET/POST /api/documents`, `POST /api/documents/text` (pasted notes), `GET/PATCH/DELETE /api/documents/:id`. The upload route uses `FileInterceptor` (multer) |
| `src/documents/documents.service.ts` | Creates, lists, renames and deletes documents. Every query includes the user's id, so nobody reaches another user's documents (404). `toDocumentDto()` is the only document shape that leaves the server |
| `src/queue/queue.module.ts` | BullMQ's connection to Redis (`REDIS_URL`), shared by every queue. Also gives BullMQ an `ioredis` client factory (it has no Redis driver of its own) |
| `src/ingestion/ingestion.module.ts` | Registers the `ingestion` queue and its worker; exports the queue so `DocumentsModule` can add jobs |
| `src/ingestion/ingestion.queue.ts` | Queue name, job shape (`{ documentId }`), retry settings, the generic failure message; `queueAgain()` queues a document a second time (recovery, "Find topics") |
| `src/ingestion/ingestion.processor.ts` | The **worker**: BullMQ calls `process(job)` for each job (2 at a time). After the last failed retry it marks the document failed |
| `src/ingestion/ingestion.service.ts` | Processes one document: read file, pages, clean, empty pages, chunks, then saves chunks + `ready` in one transaction (or `failed` with a reason) |
| `src/ingestion/ingestion.recovery.ts` | On start-up, queues every document still `processing`, so none is stuck forever |
| `src/ingestion/extract.ts` | File to text per page: `unpdf` for PDF pages, `mammoth` for DOCX, UTF-8 for TXT/paste; pseudo-pages of ~3,000 characters for files without pages |
| `src/ingestion/clean.ts` | Removes headers/footers repeated on most pages; `hasText` (FR-6 empty pages) |
| `src/ingestion/reference-list.ts` | Spots reference lists (bibliographies) by counting DOIs, catalogue numbers, links, "Retrieved", years in brackets per 1,000 characters. Those chunks get no topic, so no cards or quiz questions, but chat can still find them. Tested in `reference-list.spec.ts` |
| `src/ingestion/chunk.ts` | Splits pages into chunks of up to 480 tokens (measured with the model's tokenizer) with ~50 tokens of overlap, each with `pageStart`/`pageEnd` and `pageBreaks` (where in its text each next page starts) |
| `src/embeddings/embeddings.module.ts`, `embedding.service.ts` | The local embedding model (bge-small-en-v1.5): `embed(texts)` gives 384 numbers per text; `tokenCounter()` for chunk sizes. Downloads the model into `server/models/` on first use |
| `src/embeddings/reranker.service.ts` | The local reranker (mxbai-rerank-xsmall-v1): `score(question, texts)` reads the question with each excerpt and gives 0 to 1 for how well it answers. Also downloaded into `server/models/` (92 MB) on first use. Scores one excerpt per model run (batch 1) |
| `src/embeddings/session-options.ts` | How ONNX Runtime runs both models: memory arena off (`ONNX_MEMORY_ARENA=on` turns it back on), thread count = the container's CPU limit when there is one |
| `src/embeddings/one-at-a-time.ts` (+ spec) | A promise-chain queue: only one model run in the process at a time (per embedding batch, per reranking call), so memory stays bounded and a chat waits for at most one batch |
| `src/embeddings/download.ts` | `bun run models:download`: loads both models once so they are downloaded into `MODELS_DIR`. The API image runs it at build time |
| `src/llm/llm.module.ts`, `llm.models.ts` | The language models (`@nestjs/ai`): Gemini, then Groq and OpenRouter as fallbacks, each only if its key is in `server/.env`; `chat` = the same with Groq first. Global `AiService` |
| `src/topics/topics.module.ts`, `topics.service.ts` | Groups a document's chunks into 5 to 15 topics with one language-model call, then assigns every chunk to one topic |
| `src/rag/rag.module.ts` | Phase 4 (RAG = find the relevant chunks, then answer from them only). Registers search and the chunks route |
| `src/rag/search.service.ts` | `search(userId, question)`: the user's best excerpts for a question. Vector search (meaning) + keyword search (Postgres full-text), merged, the top 10 reranked; best first, each with the reranker's score |
| `src/rag/fusion.ts` | `reciprocalRankFusion()`: merges ranked lists by position (RRF); unit tests in `fusion.spec.ts` |
| `src/rag/rewrite.ts` | Follow-up questions (FR-14): the prompt that asks a model to rewrite "where does it happen?" into a question that stands on its own, cleaning its reply, and the fallback; unit tests in `rewrite.spec.ts` |
| `src/rag/chat.controller.ts`, `chat.service.ts` | `POST /api/chat`: follow-up rewrite, search, the "not in your notes" gate (reranker score), the streamed answer from the `chat` model (Groq first) with its sources, the citation check |
| `src/rag/prompt.ts` | The chat prompt (rules, excerpts tagged with pages, the answer style) and small helpers; unit tests in `prompt.spec.ts` |
| `src/rag/chunks.controller.ts` | `GET /api/chunks/:id`: the text behind a citation, for its owner only |
| `src/cards/` | Flashcards (Phase 5): `cards.module.ts`; `cards.controller.ts` (`/api/cards` and `POST /api/topics/:id/cards/generate`); `cards.service.ts` (ownership, add, edit, delete, report, asking for cards); `cards.queue.ts` (the "cards" queue, one job per topic); `card-generation.service.ts` + `card-generation.processor.ts` (the worker: one model call per topic, then every card checked); `cards.recovery.ts` (re-queues topics left generating); `generation.ts` (the pure parts: which excerpts, the prompt, `cleanCards`), tested in `generation.spec.ts`. Walkthrough: [phase-5-cards-quizzes.md](phase-5-cards-quizzes.md) step 3 |
| `src/queue/add-again.ts` | `addAgain()`: queues a job whose id is the id of what it works on, removing last time's finished job first (BullMQ ignores a kept id) |
| `src/quizzes/` | Quizzes (Phase 5): `quizzes.module.ts`; `quizzes.controller.ts` (`/api/quizzes`: make, list, one quiz, answer); `quizzes.service.ts` (makes the quiz inside the request with one model call and a 25 s deadline, hides the answers until a question is answered, grades); `generation.ts` (the pure parts: excerpts per topic, the prompt, `cleanQuestions` with its drop rules and the option shuffle), tested in `generation.spec.ts`. Walkthrough: [phase-5-cards-quizzes.md](phase-5-cards-quizzes.md) step 5 |
| `src/review/sm2.ts`, `mastery.ts` | Spaced review (Phase 6): when a card comes back (SM-2) and the mastery score per topic, as pure functions tested in `sm2.spec.ts` and `mastery.spec.ts`. Walkthrough: [phase-6-review.md](phase-6-review.md) |
| `src/review/review.module.ts`, `review.controller.ts`, `review.service.ts` | `/api/review`: today's queue (due, new, extra for weak topics) and grading a card (SM-2 state, history, mastery in one transaction) |
| `src/quizzes/practice.queue.ts`, `practice.service.ts`, `practice.processor.ts` | Practice quizzes for weak topics (FR-21): the "practice" queue, the worker that decides whether a 5-question practice quiz is due and makes it |
| `src/dashboard/` | `/api/dashboard` for the Today page (FR-22): review counts, streak, 14 days of activity, mastery per topic, practice quizzes waiting. `days.ts` counts days and streaks, tested in `days.spec.ts` |
| `src/review/topic-mastery.ts`, `day.ts` | `recordAnswer`: moves a topic's mastery after any answer, with the row locked (used by reviews and quizzes); `dayBounds`: where the student's day starts and ends in their time zone |
| `src/common/time-zones.ts` | `TimeZones.check(tz)`: refuses (400) a time zone Postgres does not know, before it reaches SQL |
| `src/common/clock.ts` | `Clock`: the current time as a service, so tests can move it forward a day (`TestClock` in `test/create-app.ts`) |
| `src/generation/language.ts` | The last line of the topics, cards and quiz prompts: says "write in English" when the excerpts are clearly English (share of common English words), otherwise "the same language as the excerpts". Tested in `language.spec.ts`. Walkthrough: [phase-6-review.md](phase-6-review.md) step 7 |
| `src/generation/locate-quote.ts` | Shared by cards and quizzes: finds the model's quote in its excerpt (ignoring case, spacing, dash styles; most of the quote must be word for word) and takes the page from where it sits. A quote that is not there drops the card or question. Tested in `locate-quote.spec.ts`. Walkthrough: [phase-5-cards-quizzes.md](phase-5-cards-quizzes.md) step 6 |
| `src/topics/topics.controller.ts`, `topic-queries.ts` | `GET /api/topics/:id`; `selectTopics()`, the topic query shared with the documents page (pages, excerpt count, card status and count, only the user's own) |
| `src/topics/grouping.ts` | The pure parts of topic grouping: the prompt (fixed 15,000-character budget; an evenly spaced sample of excerpts for long documents), cleaning the model's answer, assigning chunks by embedding similarity. Walkthrough: [phase-5-cards-quizzes.md](phase-5-cards-quizzes.md) step 1 |
| `src/documents/upload.ts` | Upload rules: type from the file's first bytes (PDF signature, ZIP for DOCX, UTF-8 for TXT), 20 MB limit, UTF-8 file names, friendly error messages |
| `src/common/all-exceptions.filter.ts` | Every error becomes `{ statusCode, error, message }`; unknown errors are logged and hidden behind a 500 |
| `src/types/authentication.d.ts` | Tells the auth library our user type, so `@CurrentUser()` is typed |
| `drizzle/` | **Migrations**: numbered SQL files that build the database step by step (`0000` enables pgvector, `0001` creates the tables, `0002` adds `documents.source`, `0003` adds `chunks` and `documents.empty_pages`, `0004` adds `chunks.embedding` and its HNSW index, `0005` adds `topics` and `chunks.topic_id`, `0006` adds `chunks.tsv` and its GIN index for keyword search, `0007` adds `cards`, `quizzes`, `questions`, `answers` and `topics.cards_status`, `0008` adds `chunks.page_breaks`, `0009` adds `card_reviews`, `reviews`, `topics.mastery` and `topics.answer_count`, `0010` adds `quizzes.kind`). Generated by `bun run db:generate`, applied by `bun run db:migrate`. Commit it |

Full walkthrough of Phase 1 (how a request flows through the guard, pipe, controller and filter, what a JWT is): [phase-1-auth.md](phase-1-auth.md).

**CORS** is the browser rule that blocks a page on one origin (`localhost:3000`) from calling another (`localhost:3001`) unless the server allows it. RN apps never hit it because they are not browsers.

### Tests

| File | What it is for |
| --- | --- |
| `src/app.controller.spec.ts` | **Unit test**: builds just the controller and service and checks their return values. Fast. `bun run test` |
| `src/auth/auth.service.spec.ts` | Unit tests for register and login, with fake database and token services |
| `src/documents/upload.spec.ts` | Unit tests for the file-type detection (DOCX, TXT, binary files) and file-name helpers |
| `src/ingestion/extract.spec.ts`, `clean.spec.ts`, `chunk.spec.ts` | Unit tests for text extraction (real PDF and DOCX files), header/footer removal and chunking |
| `src/core-schemas.spec.ts` | Unit tests for the `core` schemas with rules of their own: the JSON Schema sent to the models is closed on every object (Groq needs it), request limits |
| `src/topics/grouping.spec.ts`, `src/llm/llm.models.spec.ts` | Unit tests for topic grouping and for which language models are used, in which order |
| `test/create-app.ts` | Boots the app for e2e tests with fake language models (`FakeModel`: topics, chat answers, follow-up rewrites), so tests never call a real one. `chatModelOf(app).calls` shows what the chat model was sent |
| `test/fixtures/make-pdf.ts` | Builds small valid PDFs in code for tests (one page per list of lines; an empty list = a scanned page) |
| `test/quizzes.e2e-spec.ts` | End-to-end quiz tests: only checked questions saved, no answers before answering, grading once, 503 with nothing saved when the model fails, other users get 404 |
| `test/practice.e2e-spec.ts` | End-to-end practice quiz tests: wrong answers make a topic weak, the worker makes one practice quiz, not two at once, not twice in 24 hours |
| `test/dashboard.e2e-spec.ts` | End-to-end dashboard tests over simulated days: the student's date in different time zones, queue counts, streak, activity, practice quizzes |
| `test/review.e2e-spec.ts` | End-to-end review tests with a clock moved forward a day: the local day, the queue (new, due, extra), SM-2 intervals, the 20-new-cards limit, mastery, two grades at once, bad input |
| `test/cards.e2e-spec.ts` | End-to-end flashcard tests: the card job with the fake model, bad cards dropped, malformed answers retried once and never saved, the cards API, other users get 404 |
| `test/ingestion.e2e-spec.ts` | End-to-end processing tests (needs Postgres and Redis): upload, wait for the worker, check status, pages, empty pages, chunks and their embeddings; recovery |
| `test/embeddings.e2e-spec.ts` | Tests with the real embedding model: vector size, a question finds the chunk that answers it, chunks fit the token limit |
| `test/chat.e2e-spec.ts` | `POST /api/chat` with a fake model: streamed answer with sources and a page citation, follow-ups rewritten (and the fallback), the gate refusing an unrelated question, "explain like I'm new", "not in your notes", another user's document, 503 when the model fails, bad requests |
| `test/rag.e2e-spec.ts` | Search with two users: the answering chunk comes first, keyword search (stemmed, any word), one document only when asked, never another user's chunks; `GET /api/chunks/:id` (200, 404, 401, 400) |
| `eval/run.ts`, `eval/questions.json`, `eval/documents/` | `bun run eval`: the search evaluation (NFR-2). 30 questions about three Wikipedia PDFs, plus near misses and unrelated questions; reports hit rate@5 per search stage and what the gate would do. See `eval/README.md` and [phase-4-chat.md](phase-4-chat.md) |
| `test/app.e2e-spec.ts` | **End-to-end test**: boots the whole app and sends real HTTP requests with Supertest. `bun run test:e2e` |
| `test/auth.e2e-spec.ts` | End-to-end auth tests against the real local database: register, login, `/me`, 400/401/409 cases. Deletes its test users afterwards |
| `test/demo.e2e-spec.ts` | The demo account: offered only once it exists, a token without a password, its documents cannot be deleted or renamed |
| `test/security.e2e-spec.ts` | NFR-9 in one place: user A owns one of everything, user B calls every API route with A's ids (404 each, A's data unchanged), lists and chat never show A's ids or text, no token or a forged one is 401; fails when a new route has no line in its table |
| `test/documents.e2e-spec.ts` | End-to-end documents tests with two users: upload PDF/DOCX/TXT, 415 for an .exe, 413 over 20 MB, paste, rename, delete (file removed too), and that one user gets 404 for the other's documents |
| `vitest.config.ts` | Settings for **Vitest**, the test runner (same API as Jest). `globals: true` lets you skip importing `describe`/`it`/`expect`. The scripts pick the folder: `vitest run src` for unit tests, `vitest run test` for e2e. `env` gives tests their own Redis queue prefix, a fake Gemini key and no start-up recovery |

### Config

| File | What it is for |
| --- | --- |
| `package.json` | Server dependencies and scripts. `dev` = `bun --watch src/main.ts`: Bun runs the TypeScript directly and restarts when you save |
| `tsconfig.json` | TypeScript settings. `experimentalDecorators` + `emitDecoratorMetadata` are required for Nest's decorators and DI. `noEmit`: Bun runs the `.ts`, no build step |
| `.env` | **Environment variables**: settings and secrets kept out of code (`DATABASE_URL`, `JWT_SECRET`, `JWT_TTL`, `PORT`, ...). Gitignored; never commit it |
| `.env.example` | Committed template listing the variables `.env` needs, without real values |
| `drizzle.config.ts` | Tells `drizzle-kit` where the schema is and where to write **migrations** (`drizzle/`) |
| `nest-cli.json` | Used by `bunx nest g module users`, which generates module/controller/service files for you |
| `.oxlintrc.json` | Settings for **oxlint**, a fast linter (spots bugs and bad patterns). One useful rule: it flags `await`s you forgot |
| `AGENTS.md` / `CLAUDE.md` | Notes for AI coding assistants about this NestJS version, from the Nest scaffold (edited for Bun). `CLAUDE.md` just points to `AGENTS.md` |

## 5. `client/`: the Next.js website

Two Next.js ideas first:

- **App Router (file-based routing)**: a folder under `src/app/` is a URL, and `page.tsx` inside it is the screen. Same idea as Expo Router.
- **Server Components**: by default components run on the server, not in the browser. They can `await fetch(...)` directly, and only the finished HTML goes to the browser. A component that needs `useState` or click handlers must start with `'use client'`.

### Source code (you will edit these)

| File | What it is for |
| --- | --- |
| `src/app/layout.tsx` | The shell around every page: `<html>`, `<body>`, the three fonts (Bricolage Grotesque, Figtree, and Source Serif 4 for text from your notes), the page title template. Wraps every page in `<QueryProvider>`. Like a root `_layout.tsx` in Expo Router |
| `src/app/(app)/layout.tsx` | Shared layout of every logged-in page: the sidebar on the left, the page on the right (pages add their own padding with `PageContainer`). `(app)` is a route group like `(auth)`. It stays mounted while you move between its pages, like a tab navigator |
| `src/app/(app)/loading.tsx` | Grey placeholder blocks shown at once when you move to another logged-in page, while that page arrives (Next wraps each page in `<Suspense>` with this as the fallback) |
| `src/app/(app)/error.tsx` | Safety net when a logged-in page crashes while rendering (a bug): a message and Try again, with the sidebar still there. A React error boundary around every page of `(app)` |
| `src/app/not-found.tsx` | The page for a URL that matches nothing: "This page does not exist" and a link to Today, without the sidebar |
| `src/app/global-error.tsx` | Last safety net, for an error in the root layout itself: replaces the whole document, so it has its own `<html>`, `<body>` and styles |
| `src/app/(app)/page.tsx` | Today (`/`): greeting, "Upload notes", and the empty review panel |
| `src/app/(app)/documents/page.tsx` | Documents (`/documents`): header, drop zone, privacy note, empty table. Upload, paste, rename, delete; statuses update by themselves while processing |
| `src/app/(app)/ask/page.tsx` | Ask your notes (`/ask`): renders `AskChat`. Walkthrough: [phase-4-chat.md](phase-4-chat.md) step 3 |
| `src/app/(app)/topics/[id]/page.tsx`, `topics/[id]/study/page.tsx` | A topic's page with its flashcards (`/topics/<id>`) and the study mode (`/topics/<id>/study`). `[id]` is a route parameter; it is read inside `<Suspense>` (Cache Components). Walkthrough: [phase-5-cards-quizzes.md](phase-5-cards-quizzes.md) step 4 |
| `src/app/(auth)/layout.tsx` | Shared layout of `/login` and `/register`: form on the left, navy panel with the index cards on the right. `(auth)` is a **route group**: the brackets keep it out of the URL |
| `src/app/(auth)/login/page.tsx`, `register/page.tsx` | The two auth screens: heading, the form, a link to the other screen |
| `src/app/globals.css` | Global CSS. `@import "tailwindcss"` turns on Tailwind (the same class names as NativeWind). `@theme` holds the **design tokens** from Figma (colours, radii, fonts, text styles), which become classes like `bg-pen`, `text-ink-secondary`, `text-h1` |
| `src/app/favicon.ico` | The browser-tab icon |
| `src/proxy.ts` | Runs on the server before every request (it was called `middleware.ts` before Next 16). Sends visitors without a session cookie to `/login`, and forwards `/api/...` calls to NestJS with the token from the cookie added as `Authorization: Bearer` |
| `src/actions/auth.ts` | **Server Actions** `login`, `register`, `loginDemo` (the shared demo account, no password), `logout`: run on the Next server, call NestJS, and set or delete the httpOnly session cookie. The token never reaches browser JavaScript |
| `src/components/ui/` | Shared building blocks styled from the Figma components: `button.tsx` (primary/secondary/ghost/inverse; `buttonClasses()` styles a `<Link>` as a button), `text-field.tsx`, `password-field.tsx` (Show/Hide), `text-area.tsx`, `form-alert.tsx` (red error banner), `logo.tsx`, `card-stack.tsx` (the ruled index-card picture, used on the auth screens and Today), `dialog.tsx` (modal on the browser's `<dialog>`), `status-badge.tsx` (Ready / Processing / Failed), `mask-icon.tsx` (an SVG coloured by the text colour), `citation.tsx` (the yellow [p.N] tag, a button that opens the source) |
| `src/components/login/demo-offer.tsx`, `demo-login.tsx` | "Try the demo": the Server Component asks the API at request time whether there is a demo account; the client box logs in with one click (`use-demo-login.ts` -> `loginDemo` Server Action) |
| `src/components/login/login-form.tsx`, `register/register-form.tsx` | The forms: React Hook Form + the `core` Zod schema for field errors, `useLogin` / `useRegister` to submit |
| `src/components/documents/` | Documents page: `drop-zone.tsx` (drag and drop or choose files; shows uploads in progress and refused files), `upload-button.tsx` (header button, opens the same picker), `paste-notes-dialog.tsx`, `document-table.tsx` (the list), `row-menu.tsx` (the "..." menu, built on the browser's Popover API), `document-dialogs.tsx` (Rename and Delete), `topics-dialog.tsx` (a document's topics, from the Topics column; each name links to its topic page); `find-topics-button.tsx` ("Find topics" in the Topics column of a ready document without topics) |
| `src/components/ask/` | Ask page: `ask-chat.tsx` (the page: header, messages, composer, source panel), `assistant-message.tsx` (one answer, or the not-in-notes card), `answer-text.tsx` (answer text with numbered points; [p.N] tags become `Citation` buttons), `not-in-notes-card.tsx`, `source-panel.tsx` (the excerpt behind a tag; full screen on phones), `composer.tsx` (question box, Send/Stop), `document-picker.tsx`, `explain-toggle.tsx` |
| `src/components/home/` | The Today page (`/`): `today-view.tsx` puts together `review-hero.tsx` (today's count, time, first card), `topic-mastery.tsx` (bars per topic, weak callout), `streak-panel.tsx` (daily streak, 14 days), `last-quiz.tsx`, `recent-documents.tsx`; `today-empty.tsx` (nothing uploaded yet), `user-greeting.tsx`. Walkthrough: [phase-6-review.md](phase-6-review.md) step 6 |
| `src/services/dashboard.ts`, `hooks/queries/use-dashboard.ts` | `getDashboard()` (sends the browser's time zone) and its query |
| `src/hooks/mutations/mark-progress-old.ts` | After a grade, a quiz answer or a card change: marks the dashboard and the review queue old without fetching them |
| `src/app/(app)/review/page.tsx` | Today's spaced review (`/review`). Walkthrough: [phase-6-review.md](phase-6-review.md) step 5 |
| `src/components/review/` | `review-session.tsx` (rounds with a fixed deck, keys, edit/report, the summary with mastery and "Review N more cards"), `grade-buttons.tsx` (Forgot/Hard/Good/Easy from Figma) |
| `src/services/review.ts` | `getReviewQueue()` (sends the browser's time zone), `submitReview({ cardId, button })` |
| `src/hooks/queries/use-review-queue.ts`, `hooks/mutations/use-submit-review.ts` | Today's queue, and grading one card (marks the queue old without fetching it) |
| `src/lib/time-zone.ts` | `browserTimeZone()`: the student's IANA time zone, read in the browser |
| `src/app/(app)/quizzes/page.tsx`, `quizzes/[id]/page.tsx` | Quizzes (`/quizzes`: make one, recent ones) and one quiz (`/quizzes/<id>`). Walkthrough: [phase-5-cards-quizzes.md](phase-5-cards-quizzes.md) step 5 |
| `src/components/quizzes/` | `new-quiz.tsx` (choose a document and up to 5 topics), `recent-quizzes.tsx`, `quiz-view.tsx` (header with score and question dots, one question at a time), `question-card.tsx` (options, instant grade, explanation with page tag), `quiz-score.tsx` (the end: score per topic) |
| `src/components/shared/source-dialog.tsx` | `SourceDialog`: the excerpt behind a p.N tag on a card or a quiz question |
| `src/components/shared/load-error.tsx` | `LoadError`: what a page shows when a read fails. 404/400 for an id in the URL = "not found" with a link back; anything else = the message and Try again (reruns the query) |
| `src/components/shared/not-found-panel.tsx` | `NotFoundPanel`: the "Not found" card with one link out, used by `not-found.tsx` and `LoadError` |
| `src/components/topics/` | Topic page and study mode: `topic-view.tsx` (header with "Quiz me", Make cards, the "Making cards…" panel), `card-list.tsx` (cards with Edit, Report, Delete), `card-form-dialog.tsx` (add or edit a card), `flashcard.tsx` (the lined index card that turns over), `study-session.tsx` (one card at a time, keys, progress, end screen; nothing is recorded, grading is on /review) |
| `src/components/layout/` | The app shell: `page-container.tsx` (padding and the 1104px column of normal pages), `sidebar.tsx` (logo, links, user), `sidebar-nav.tsx` (the links; highlights the current page with `usePathname()`, inside `<Suspense>` because pages with a parameter only know their path per request; pages not built yet show "Soon"; on phones five equal tabs, icon over a short label), `sidebar-user.tsx` (initials, email, Log out icon) |
| `src/components/providers/query-provider.tsx` | Client Component that gives TanStack Query to everything inside it, and adds the React Query Devtools panel (development only) |
| `src/services/api.ts` | `api`, the shared **axios** instance (in the browser `baseURL` = `/api` on our own site, forwarded by `proxy.ts`; on the server, NestJS directly); `getErrorMessage(err)`, which turns any failed request into a message for the UI; `isNotFound(err)` (404 or 400: nothing to show, trying again cannot help) |
| `src/services/auth.ts` | `getMe()` (`GET /auth/me`, checks the reply with the `core` schema, returns the user or **throws**), and `loginUser` / `registerUser` / `logoutUser`, which call the Server Actions and throw on failure |
| `src/services/chat.ts` | `CHAT_API`, the `ChatMessage` type (a message with our `data-sources` / `data-not-in-notes` parts), `getChunk(id)` (`GET /chunks/:id`), `readChatError()` (turns a failed chat request back into a status and message) |
| `src/services/quizzes.ts` | `createQuiz`, `getQuiz`, `listQuizzes`, `submitAnswer` |
| `src/services/cards.ts` | `getTopic`, `listCards`, `generateCards`, `createCard`, `updateCard`, `deleteCard`, `reportCard` |
| `src/services/documents.ts` | `listDocuments`, `uploadDocument` (multipart `FormData`), `pasteNotes`, `renameDocument`, `deleteDocument` |
| `src/hooks/queries/use-me.ts` | `useMe()`: the logged-in user, cached under the key `['me']`. The greeting and the sidebar both use it; TanStack Query sends one request |
| `src/hooks/use-ask-chat.ts` | `useAskChat()`: `useChat()` from `@ai-sdk/react` set up for `/api/chat` (keeps the conversation, reads the stream, checks the data parts with core schemas). Not in `queries/`: a streaming conversation is not a cached read |
| `src/hooks/queries/use-chunk.ts` | `useChunk(id)`: the text of one excerpt for the source panel, cached forever |
| `src/hooks/queries/use-document.ts` | `useDocument(id)`: one document with its topics (only fetched while the topics dialog is open) |
| `src/hooks/queries/use-quizzes.ts`, `use-quiz.ts` | The recent quizzes, and one quiz (`['quizzes', id]`) |
| `src/hooks/queries/use-topic.ts`, `use-cards.ts` | `useTopic(id)` (asks again every 2 s while cards are being made) and `useCards(topicId)` |
| `src/hooks/queries/use-documents.ts` | `useDocuments()`: the user's documents, key `['documents']`. Asks again every 2 s while any document is processing (polling) |
| `src/hooks/mutations/` | `use-login.ts`, `use-register.ts`, `use-demo-login.ts` (save the user in the cache, go to the next page), `use-logout.ts` (clear the cache, go to `/login`); `use-upload-document.ts`, `use-paste-notes.ts`, `use-rename-document.ts`, `use-delete-document.ts` (each refetches `['documents']` when it succeeds); `use-find-topics.ts` (POST /documents/:id/topics); `use-generate-cards.ts`, `use-create-card.ts`, `use-update-card.ts`, `use-delete-card.ts`, `use-report-card.ts`, which all refresh through `refresh-cards.ts` (the topic, its cards, the documents list, the review queue); `use-create-quiz.ts` (puts the new quiz in the cache and opens it), `use-submit-answer.ts` (writes the grade into the cached quiz) |
| `src/lib/config.ts` | `API_URL` (where NestJS is; the run-time `API_URL` variable first, then `NEXT_PUBLIC_API_URL` from `client/.env`) and `SESSION_COOKIE` (the cookie's name) |
| `src/lib/check-upload.ts` | `checkUpload(file)`: wrong type, over 20 MB or empty, checked in the browser before uploading (the server checks again) |
| `src/lib/next-path.ts` | `getNextPath()`: where to go after login (`?next=`), only if it is a path on this site |
| `src/lib/to-paragraphs.ts` | `toParagraphs(text)`: splits an excerpt into paragraphs for display (Ask source panel, card source dialog) |
| `src/lib/query-client.ts` | `getQueryClient()`: creates the TanStack `QueryClient` with shared defaults (1 minute fresh, retry network/5xx errors twice, never retry 4xx). A 401 from any query logs the user out (`endSession()`, also used by the chat) |
| `public/icons/` | SVG icons downloaded from the Figma file. Files in `public/` are served at `/`, e.g. `/icons/alert.svg`. The sidebar uses them as a CSS **mask** (the file gives the shape, the text colour gives the colour), so one file covers grey, blue and faded |

How login works end to end (cookies, the proxy, Server Actions): [phase-2-client-auth.md](phase-2-client-auth.md).

**axios** is an HTTP client, an alternative to `fetch`. It turns JSON for you, throws on any 4xx/5xx status (with `fetch` you check `res.ok` yourself), and one shared instance holds the base URL (later also the auth token).

**TanStack Query** is the same library you may know from React Native. It stores the result of each API call in a cache under a **query key** (`['me']`), and handles loading/error state, retries, and refetching when the tab regains focus. Components ask for data with a hook; they never store API results in `useState`.

How a request flows:

```
SidebarUser (component) ->  useMe() (hook)  ->  getMe() (service)  ->  api.get (axios)  ->  proxy.ts  ->  NestJS
   shows the user           caching, retries     the API call + Zod check  base URL, errors   adds the token
```

How `src/` is split:

- `app/`: only route files (`page.tsx`, `layout.tsx` and the other special names).
- `components/<page>/`: UI, one folder per page (`home/` for `app/page.tsx`). `components/ui/` holds the shared building blocks (buttons, inputs); `components/layout/` the app shell (sidebar); `components/providers/` holds app-wide wrappers.
- `actions/`: Server Actions, for work that must happen on the Next server (setting the httpOnly login cookie).
- `services/`: every call to the NestJS API, one file per area (`auth.ts`, later `documents.ts`). Plain async functions that throw on failure. Server Components can call them directly.
- `hooks/`: custom hooks. A hook is a function named `use...` that calls other hooks (`useState`, `useQuery`). Hooks only run in Client Components (files starting with `'use client'`).
  - `hooks/queries/`: **reading** data with `useQuery` (`useMe`, later `useDocuments`, `useCards`). Runs on its own when the component shows, caches the result.
  - `hooks/mutations/`: **changing** data with `useMutation` (`useLogin`, `useUploadDocument`, later `useDeleteCard`). Runs only when you call `mutate()`, e.g. on a button click or form submit; afterwards it usually tells the matching query to refetch.
- `lib/`: app setup that is neither UI nor an API call (the query client, config).

Import with the `@/` alias: `import { useMe } from '@/hooks/queries/use-me'`.

**Why `getQueryClient()` has two branches:** Next.js also renders Client Components once on the server. On the server it makes a new client for every request, so one user's cached data can never reach another user. In the browser it reuses one client, so the cache survives moving between pages.

### Config

| File | What it is for |
| --- | --- |
| `package.json` | Client dependencies and scripts: `dev`, `build`, `lint`, `typecheck` |
| `next.config.ts` | Next.js settings. `transpilePackages: ['core']` lets Next compile `core`'s raw TypeScript. `cacheComponents` turns on the new caching and streaming model. `BUILD_STANDALONE=1` (set only in `Dockerfile.web`) adds `output: 'standalone'` for the Docker image |
| `tsconfig.json` | TypeScript settings. `"@/*"` alias: `@/components/x` means `src/components/x` |
| `.oxlintrc.json` | oxlint settings with the React, Next.js and accessibility (jsx-a11y) rule sets. Example: it warns when you use `<img>` instead of Next's `<Image>`, or forget `alt` text |
| `next-env.d.ts` | Generated by Next so TypeScript understands Next-specific types. Do not edit |
| `tsconfig.tsbuildinfo` | TypeScript's cache to speed up type-checking. Generated, gitignored |
| `.env` / `.env.example` | `NEXT_PUBLIC_API_URL`, the API address. Only the Next server and `proxy.ts` use it now; the browser calls `/api` on its own site. Anything prefixed `NEXT_PUBLIC_` is visible in the browser: never put a secret there |
| `AGENTS.md` | Next.js's note for AI assistants: this version is newer than their training, read `node_modules/next/dist/docs` |
| `.next/` (folder) | Next's build and dev output. Generated, gitignored |

## 6. Which files you will actually touch

- **Day to day:** `server/src/**`, `client/src/**`, `core/src/**`, `server/.env`, `client/.env`
- **Sometimes:** each `package.json` (through `bun add`), `docker-compose.yml`, `README.md`, this file
- **Almost never:** the `tsconfig.json` files, `.oxlintrc.json` files, `bunfig.toml`, `.editorconfig`, `.gitattributes`, `nest-cli.json`
- **Never by hand:** `bun.lock`, `node_modules/`, `.next/`, `next-env.d.ts`, `*.tsbuildinfo`

## 7. Tool versions and why

- **TypeScript `~7.0.2` in every package**, the same as helpdesk. One compiler version means the same code is checked the same way everywhere.
- **oxlint instead of ESLint in both apps.** ESLint needs `typescript-eslint` to read TypeScript, and that does not support TypeScript 7.0 yet (it supports below 6.1, or the 7.1 beta). helpdesk also lints its client with oxlint.
