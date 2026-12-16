# Study Buddy

Learning project: a student's own notes and PDFs become cited answers, flashcards, quizzes and spaced review. The user is a React Native developer learning web frontend, backend, databases and applied AI. Explain new concepts briefly (with an RN comparison where one exists) and keep work at course scope, not production scope.

## Project docs

- `Study-Buddy-SRS-and-Implementation-Plan.md` - requirements (FR-n, NFR-n IDs), tech stack, and the 8-phase plan. Work through the phases in order.
- `docs/project-files.md` - what every file is for, written for a beginner. Update it when adding, moving or removing files.
- `README.md` - setup, first run, commands table.
- `docs/phase-1-auth.md` - Phase 1 walkthrough (auth request flow, decorators, JWT, migrations).
- `docs/phase-2-client-auth.md` - client auth walkthrough (httpOnly cookie, proxy.ts, Server Actions, forms).
- `docs/phase-3-ingestion.md` - Phase 3 walkthrough, one section per step (uploads, multer, storage, ownership, dialog/popover).
- `docs/phase-4-chat.md` - Phase 4 walkthrough (vector + keyword search, RRF, reranker, streaming chat, citations, checkpoint).
- `docs/phase-5-cards-quizzes.md` - Phase 5 walkthrough (topics budget, Find topics, cards, quizzes).
- Figma "Study Buddy - UI" (file key `A7e9ms7oyUbBjtaeVRSZiw`): screens Today, Ask your notes, Review session, Documents, Quiz, mobile review; Components page (Icons, Button, Nav item, Status badge, Citation, Logo, Sidebar). No auth screens in Figma; ours follow its theme.

## Status (2026-12-10)

Phase 0 and Phase 1 (backend auth) done and verified: `users` + `documents` tables, pgvector enabled, register / login / `/auth/me`, global JWT guard, validation pipe, global error filter; 7 unit + 9 e2e tests pass; curl checkpoint passed.

Phase 2 done and verified in a browser: login and register pages in the Figma theme (React Hook Form + `core` schemas), token in an httpOnly cookie, `proxy.ts` page guard + API forwarding, logout, 401 -> logout; app shell with the Figma sidebar, empty Today (`/`) and Documents (`/documents`) pages.

- Postgres runs in Docker (`docker compose up -d`), port 5433. Start Docker Desktop first.
- The API dev server (`bun --watch`) does not reload when `core` changes: restart it after editing `core`.
- Never write, print or ask for secrets (`JWT_SECRET`, DB passwords) in chat. Claude cannot read or edit `.env*` files; the user edits them.
- git: branch `master`, no remote. Work is committed step by step. Commit or push only when asked.

Phase 3 done (plan approved 2026-12-10, one commit per step; walkthrough `docs/phase-3-ingestion.md`):
1. Upload + document management: DONE and verified (API e2e with two users, browser test), committed. Documents stay `processing` until step 2.
2. Processing: DONE and verified (unit, e2e, browser), committed. BullMQ queue `ingestion` + worker in the API process; `unpdf` per page, `mammoth`, header/footer removal (PDF only), pseudo-pages of ~3,000 chars for DOCX/TXT/paste, chunks with page_start/page_end, `documents.empty_pages` (FR-6), recovery re-queues `processing` docs on start-up, client polls every 2 s while processing.
3. Embeddings: DONE and verified, committed. `@huggingface/transformers` 4.3 runs `Xenova/bge-small-en-v1.5` (q8) under Bun and Node; model cached in `server/models/` (gitignored, `MODELS_DIR`). Chunks are now sized in real tokens (480 + 50 overlap; 350 words measured 782 tokens). `chunks.embedding vector(384)` + HNSW cosine index (migration 0004). 50-page generated PDF: 3.5 s.
4. Topics: DONE and verified (fake model in tests; real Gemini on 2026-12-11: API + browser 23/23), committed. `@nestjs/ai` 1.0 + AI SDK 7: models `gemini` (`GEMINI_MODEL`, default `gemini-flash-latest`), optional `groq`/`openrouter` as fallbacks of `default`. One `generateObject` call with chunk previews -> clean -> assign each chunk by embedding similarity. All models failing = ready without topics.
5. Checkpoint: PASSED 2026-12-11, committed. Generated 50-page PDF ready in 11.8 s (67 chunks, pages 1-50, all embedded and in a topic, 10 correct topics via Groq while Gemini was out of quota); browser 23/23. Fixes from it: Gemini `thinkingLevel: 'low'` (quota; free-tier latency 5 to 70 s either way), topics schema `z.strictObject` (Groq requires `additionalProperties: false`), 45 s timeout per attempt.

Phase 4 done (plan approved 2026-12-11, one commit per step; walkthrough `docs/phase-4-chat.md`). Decisions: chat answers from Groq first (Gemini, OpenRouter fallbacks); eval set = 3 Wikipedia PDFs in `server/eval/`; chats not saved (no tables in the SRS).
1. Vector search + `GET /api/chunks/:id` + `bun run eval`: DONE and verified, committed. Baseline vector only: hit rate@5 83% (25/30), @1 57%, MRR 0.68. Vector distance cannot gate "not in notes" (ranges overlap); the gate needs the reranker (step 4).
2. Streaming `POST /api/chat`: DONE and verified, committed. First word 0.6 to 0.8 s via Groq through proxy.ts. Fixes found: Next gzip buffered the SSE stream (fixed with `Cache-Control: no-cache, no-transform`), gpt-oss reasoning chunks dropped + `reasoningEffort: 'low'`, answer style moved after the question (ignored in the system prompt), CJK brackets in citations. Groq free tier 8,000 tokens/min = about 3 questions a minute.
3. Ask page `/ask`: DONE and verified (browser 21/21 with real models, 375 px), committed. `useChat` (`@ai-sdk/react` 4.0.200 pinned, it needs exactly `ai` 7.1.4), page tags -> source panel, not-in-notes card, Explain switch, "Explain it simpler" = `regenerate`. Not built: "Make flashcards from this" (Phase 5), "Open full document", highlighted sentence.
4. Hybrid search: DONE and verified (eval, unit, e2e, live through proxy), committed. `chunks.tsv` generated column + GIN (migration 0006), keyword search with OR'ed `plainto_tsquery`, RRF (k 60), reranker `mixedbread-ai/mxbai-rerank-xsmall-v1` q8 on the fused top 10 (~1.2 s), gate `NOT_IN_NOTES_SCORE` 0.03, follow-up rewrite via model `chat` (4 s cap, fallback = last two questions). Eval: @5 93% (28/30), @1 90%, MRR 0.91. bge-reranker-base (SRS) measured worse and 2.8 s; MiniLM worse. Gate catches only clearly unrelated questions; near misses rely on the prompt's refusal sentence. Live first word 1.5 to 2.2 s.
5. Checkpoint: PASSED 2026-12-15, not committed yet. Eval @5 93%; gate refuses 6/6 unrelated, model refuses near misses; citations through the proxy: 20/20 open the right excerpt, 10/10 answers cite the expected page, 19/20 supported (1 over-citation by the model); browser 23/23 incl. a typed follow-up and a near miss. Fix from it: several excerpts can cover one page, so `data-sources` carries text and tags use `claimBefore` + `sourceForCitation` (core).
Phase 5 done, step 6 not committed yet (plan approved 2026-12-15, one commit per step; walkthrough `docs/phase-5-cards-quizzes.md`). Decisions: cards and quizzes from Groq first (Gemini, OpenRouter fallbacks); cards made on demand per topic; "Make flashcards from this" in chat left out; grade buttons are Phase 6.
1. Reliable topics: DONE and verified (unit, e2e, real models, browser 6/6), committed. Topics prompt has a fixed 15,000-char budget (~5,000 tokens; measured ~3 chars/token), evenly spaced sample of 107 excerpts above that; Entropy/Photosynthesis now get 7/10 topics via Groq (were refused with 413). `POST /documents/:id/topics` (202) reruns processing for a ready document with no topics (409 otherwise, since rerunning replaces chunk ids); "Find topics" button in the Topics column.
2. Schema: DONE and verified (unit, e2e), committed. Migration 0007: `cards`, `quizzes`, `questions`, `answers`, `topics.cards_status`; no `quizzes.topic_ids`/`score` (questions have `topic_id`; score counted from answers); `answers.question_id` unique; core `cards.ts`, `quizzes.ts`.
3. Card generation + cards API: DONE and verified (unit, e2e, real-model dry run 9/9 supported), committed. `src/cards/`: queue `cards` (job per topic, jobId = topic id, 1 attempt, concurrency 1), `CardGenerationService` (excerpt budget 12,000 chars, model `generate`, one retry on wrong shape, `cleanCards` drops bad cards), `CardsRecovery`, `CardsService` (ownership via topics -> documents; UPDATE/DELETE use an `inArray` subquery). Routes: `GET /topics/:id`, `POST /topics/:id/cards/generate` (202; 409 while generating or when AI cards exist), `GET /cards?topicId=`, `POST /cards`, `PATCH/DELETE /cards/:id`, `POST /cards/:id/report`. Known limit: an excerpt can span 2 pages; the model picks the page.
4. Cards UI: DONE and verified (browser 25/25 with Groq, 375 px), committed. `/topics/[id]` (card list, Make cards with polling, add/edit/delete/report, source dialog) and `/topics/[id]/study` (flip card from the Figma review screen, Space/arrows, reported cards left out, deck fixed at start). Routes with params read `params` inside `<Suspense>`; `SidebarNav` (usePathname) is wrapped in Suspense with a static `NavList` fallback, else pages with params fail (cacheComponents). Topic names in the Documents topics dialog link to the topic page.
5. Quizzes: DONE and verified (unit 116, e2e 60, browser 23/23 with Groq, real dry runs read beside the notes), committed. `src/quizzes/`: `POST /quizzes` makes the quiz inside the request (one `generate` call, 25 s deadline for both tries because Next's proxy cuts forwarded requests at 30 s; 503 with nothing saved on failure), `cleanQuestions` drops bad questions and shuffles MCQ options, `GET /quizzes` (20 newest with counts), `GET /quizzes/:id` (no answers until answered), `POST /quizzes/:id/answers` (insert ON CONFLICT DO NOTHING -> 409). Model `generate` now runs gpt-oss with reasoning `medium` (low wrote ambiguous questions); about 5,000-6,000 Groq tokens per quiz = about one quiz a minute on the free tier. Client: `/quizzes` (pick topics, recent quizzes), `/quizzes/[id]` (Figma quiz screen, dots, score), "Quiz me" on topic pages. Figma MCP Starter-plan call limit reached: the quiz screen was built from its layout (fetched earlier) and the theme tokens.
6. Checkpoint: PASSED 2026-12-16, not committed yet. NFR-1 round 1 failed 39/50 (7 cited the neighbouring page: excerpts span pages and the model guessed); fix = `chunks.page_breaks` (migration 0008) + a `quote` per card/question, page computed from where the quote sits (`src/generation/locate-quote.ts`, longest word-for-word part >= 60%), quote not found = dropped; prompt rules: no option that is the right answer in other words/units, no figure the excerpt gives twice. Groq cut gpt-oss at exactly 3,072 output tokens when none was asked (6/9 quizzes truncated): `GENERATE_MAX_OUTPUT_TOKENS` 6000. Round 3: 48/50 (two independent graders agreed; 0 wrong pages). NFR-7: broken-JSON e2e added. Browser cards 25/25, quizzes 23/23. Topics/cards/quizzes prompts end with `LANGUAGE_REMINDER` (Groq once wrote German topics). Groq free tier ~200,000 tokens/day: a full NFR-1 run uses about half.
- Open issue: Gemini free tier = 20 requests/day (`gemini-3.8-flash`) and often times out or answers 503; Groq answers as fallback.

## Structure

Bun workspace with the same layout as `D:\learning\helpdesk`: one `bun.lock`, one hoisted `node_modules` at the root (`bunfig.toml`: `linker = "hoisted"`). No Turborepo.

```
client/   Next.js 16.5 App Router, React 19, Tailwind v4, axios, TanStack Query v5    :3000
server/   NestJS 12 (ESM) run directly by Bun, no build step; Drizzle + pg; Vitest    :3001/api
core/     Zod schemas shared by client and server; TypeScript source, no build step
docker-compose.yml   Postgres 19 + pgvector (:5433) and Redis (:6379)
```

Deviations from the SRS: Bun instead of pnpm + Turborepo; oxlint instead of ESLint; no shadcn/ui (the Figma file has its own components, built in `client/src/components/ui/`); reranker mxbai-rerank-xsmall-v1 instead of bge-reranker-base (measured, `docs/phase-4-chat.md` 4.4).

### core

- `core/src/index.ts` is the public API. Import with `from 'core'`, never from files inside it. client and server depend on it with `"core": "workspace:*"`.
- `core/src/health.ts` - `healthResponseSchema` / `HealthResponse` (body of `GET /api/health`).
- `core/src/documents.ts` - `DOCUMENT_MAX_BYTES` (20 MB), `PASTE_MAX_CHARS`, `UPLOAD_EXTENSIONS`, `documentSchema` / `DocumentDto` (incl. `emptyPages`, `topicCount`), `documentDetailSchema` (+ `topics`), `documentListSchema`, `pasteNotesSchema`, `renameDocumentSchema`, `uploadFieldsSchema`, `documentIdSchema` (for `@Param('id', { schema })`).
- `core/src/chat.ts` - `chunkIdSchema`, `chunkSourceSchema` / `ChunkSourceDto`, `chatRequestSchema`, `chatSourceSchema` (with text), `notInNotesSchema`, `NOT_IN_NOTES_ANSWER`, `parseCitations` (also reads `【p.N】`), `claimBefore` + `sourceForCitation` (which excerpt a tag opens when several cover the page), `CHAT_QUESTION_MAX_CHARS` (Phase 4).
- `core/src/cards.ts` - `cardGenerationSchema` (the model's answer: front, back, excerpt, page; loose, the server drops bad cards), `cardSchema` / `CardDto`, `cardListSchema`, `cardsStatusSchema`, `createCardSchema`, `updateCardSchema` (at least one side), `cardsQuerySchema`, `cardIdSchema`, `CARD_FRONT_MAX_CHARS`/`CARD_BACK_MAX_CHARS` (Phase 5).
- `core/src/quizzes.ts` - `quizGenerationSchema` (the model's answer; loose), `createQuizSchema` (1 to 5 different topics), `submitAnswerSchema`, `answerResultSchema`, `quizQuestionSchema` (no right answer until answered), `quizSchema`, `QUIZ_QUESTION_COUNT` 10, `QUIZ_TOPICS_MAX` 5.
- `core/src/topics.ts` - `TOPICS_MIN`/`TOPICS_MAX` (5/15), `topicGroupingSchema` (the LLM's answer), `topicSchema` / `TopicDto`.
- `core/src/auth.ts` - `registerSchema` / `loginSchema` (request bodies; email trimmed + lowercased, password 8 to 128), `publicUserSchema` / `PublicUser` (`id`, `email`, `createdAt` ISO string), `authResponseSchema` / `AuthResponse` (`accessToken`, `expiresIn`, `user`).
- Put every request and response schema here, one file per area. Keep `core` free of React, NestJS, Drizzle and DOM/Node APIs.

### server

- `src/main.ts` - creates the app, `configureApp(app)`, listens on `PORT` (3001).
- `src/app.setup.ts` - `configureApp`: global `StandardSchemaValidationPipe`, `setGlobalPrefix('api')`, CORS for `WEB_ORIGIN`. e2e tests call it too.
- `src/app.module.ts` - root module: `ConfigModule` (loads `server/.env`), `DbModule`, `UsersModule`, `AuthModule`, `StorageModule` (`@nestjs/storage`, global; default disk `documents` = `LocalDisk` at `STORAGE_DIR`/documents, default `server/storage`, gitignored), `QueueModule` (`src/queue/`: BullMQ connection from `REDIS_URL`, ioredis client factory), `DocumentsModule` (imports `IngestionModule`); `APP_FILTER` = `AllExceptionsFilter`. `app.setup.ts` also raises the JSON body limit for pasted notes.
- `src/app.controller.ts` / `app.service.ts` - `GET /api` (hello) and `GET /api/health`, both `@Public()`.
- `src/db/schema.ts` - Drizzle tables `users`, `documents` (incl. `empty_pages integer[]`), `chunks` (document_id cascade, topic_id set null, position, page_start, page_end, text, page_breaks integer[] (offsets where each next page starts; empty before migration 0008), embedding vector(384) + HNSW index), `topics` (document_id cascade, position, name, summary, cards_status), `cards` (topic_id cascade, chunk_id set null, front, back, source_page, created_by, reported), `quizzes` (user_id), `questions` (quiz_id + topic_id cascade, chunk_id set null, type, prompt, options jsonb, correct_index, explanation, source_page, difficulty), `answers` (question_id unique cascade, user_id, chosen_index, is_correct), enums `document_status`, `document_source` (`pdf`, `docx`, `txt`, `paste`); `User` / `Document` row types. `src/db/db.module.ts` - `DrizzleModule.forRootAsync` (global), `Database` type; inject with `@InjectDrizzle() db: Database`. `src/db/create.ts` (`db:create`), `src/db/ping.ts` (`db:ping`).
- `drizzle/` - migrations (commit). `0000_enable_vector.sql` is custom (`drizzle-kit generate --custom`), later ones generated from `schema.ts`. Never edit an applied migration; change `schema.ts` and generate a new one.
- `src/users/` - `UsersService` (`findByEmail`, `findById`, `create`) and `toPublicUser()` (the only user shape returned to clients; never the hash).
- `src/auth/` - `AuthModule` configures `@nestjs/authentication` (`AuthenticationModule.forRootAsync`: HS256 access token from `JWT_SECRET`, `ttl` from `JWT_TTL` (default 1h), `refreshToken: false`) which installs a **global guard**: every route needs `Authorization: Bearer <token>` unless `@Public()`. `JwtAuth` (`jwt-auth.provider.ts`) turns the token's `sub` into the user (`@CurrentUser()`). `AuthService`: `PasswordHasher` (scrypt) + `TokenService.issue`. Login answers 401 `Invalid email or password` for both unknown email and wrong password.
- `src/documents/` - `DocumentsController` (`GET/POST /documents`, `POST /documents/text`, `GET/PATCH/DELETE /documents/:id`, `POST /documents/:id/topics` = Find topics), `DocumentsService` (every query scoped by `user_id`; other users' documents are 404, NFR-9; inject the disk as `StorageDisk`), `upload.ts` (`FileInterceptor` options: `uploadToDisk` streams to storage, type from bytes, 20 MB -> 413, wrong type -> 415 with a friendly message, `defParamCharset: 'utf8'` for file names). Pasted notes are stored as a `.txt` file too.
- `src/ingestion/` - queue `ingestion` (`ingestion.queue.ts`: name, job `{ documentId }`, jobId = document id, 3 attempts), `IngestionProcessor` (worker, concurrency 2, marks failed after the last attempt), `IngestionService.process` (extract -> clean -> empty pages -> chunk by tokens -> embed -> one transaction that locks the document row FOR UPDATE), `IngestionRecovery` (re-queue `processing` on boot; removes a finished/failed job with the same id first, since BullMQ ignores add() for a kept id). Pure functions with unit tests: `extract.ts` (`UnreadableDocumentError` = fail at once, no retry), `clean.ts`, `chunk.ts`. `DocumentsService.insert` adds the job; if Redis is down it undoes the upload (503). Tests build PDFs with `test/fixtures/make-pdf.ts`; real DOCX files come from `mammoth/test/test-data`.
- `src/embeddings/` - `EmbeddingService`: `embed(texts)` (384-dim normalized, CLS pooling, batches of 16), `tokenCounter()` for the chunker, `QUERY_PREFIX` for search questions (Phase 4). `RerankerService.score(question, texts)` (cross-encoder, `AutoModelForSequenceClassification`, sigmoid of the logit, batches of 8; `RERANKER_MODEL` env overrides the default). Models load lazily once. Bun's blocked postinstalls for `onnxruntime-node`/`protobufjs` are not needed on Windows; leave them blocked.
- `src/llm/` - `LlmModule` (global `AiModule.forRootAsync`, retry 2 attempts, 45 s timeout per attempt); Gemini gets `providerOptions.google.thinkingConfig.thinkingLevel = 'low'` (`minimal` is refused), Groq `reasoningEffort: 'low'`; model `chat` = Groq, Gemini, OpenRouter; model `generate` (cards, quizzes) = same order, gpt-oss reasoning `medium`; `buildModels(config)` registers only providers with keys; startup fails with no provider key at all.
- `src/rag/` - `RagModule`: `SearchService.search(userId, question, { documentId? })` = `candidates()` (vector top 20, in a transaction with `SET LOCAL hnsw.iterative_scan = strict_order` so the user filter cannot starve the HNSW index; keyword top 20 on `tsv`; `reciprocalRankFusion` from `fusion.ts`) -> `rerank()` (top 10, best first, `score`). Every query user-scoped via join to documents. `ChunksController` `GET /chunks/:id` (`ChunkSourceDto`, 404 for other users).
- `src/rag/` chat - `ChatController` `POST /chat` returns a web `Response` (`createUIMessageStreamResponse`, header `no-transform` or Next's gzip buffers the stream). `ChatService.answer`: `lastQuestion` -> `standaloneQuestion` (follow-ups only: `generateText` model `chat` with `rewrite.ts` prompt, `AbortSignal.timeout(4000)`, fallback = last two questions) -> search -> gate (`NOT_IN_NOTES_SCORE` 0.03 on the reranker's best, no model call, `data-not-in-notes` with up to 3 non-reference topics) -> `ai.streamText({ model: 'chat' })` with `CHAT_INSTRUCTIONS` + `chatPrompt` (top 5, `[Source n] title, p.X-Y`, ANSWER STYLE last) -> waits for the first chunk (all models failing = 503 before any byte) -> stream: start, `data-sources`, text (reasoning-* dropped) -> on finish logs model, first word ms, citations; warns on uncited answers and pages not retrieved (NFR-3). Tests: `FakeModel` for `chat` in `test/create-app.ts` (cites the first source's page; rewrites to `<q> (about: <first question>)`; `FAIL-CHAT` / `FAIL-REWRITE` = failures; `chatModelOf(app).calls`; fake `generate` answers good cards + a page-999 card + a repeat; markers `FAIL-GENERATE` (cards and quizzes), `MALFORMED-ONCE`, `MALFORMED-ALWAYS`. Fake failures must be text markers, never a process-local switch: any test file's worker may run a queued job).
- `eval/` - `bun run eval [--reingest]`: app context (QUEUE_PREFIX=eval, no recovery), user `eval@studybuddy.local` owns the 3 PDFs (processed once via `IngestionService.process`), 30 questions + 8 near misses + 6 unrelated in `questions.json`; prints hit rate@5/@1 and MRR per stage (vector, keyword, fused, reranked), misses, reranking time, best reranker scores, what the gate refuses. `RERANKER_MODEL=<id>` compares rerankers.
- `src/generation/locate-quote.ts` - `findQuote` / `pageAt` / `locate`: cards and questions carry a `quote`; the server finds it in the excerpt (normalised; longest word-for-word part >= 60% of the quote's words and 15 chars; `...` splits parts) and takes the page from the excerpt's `page_breaks`. Quote not found = item dropped. Excerpts without page breaks (made before 0008) keep the model's page if inside the excerpt.
- `src/quizzes/` - quizzes (Phase 5 step 5): see Status above; pure `generation.ts` (`pickQuizExcerpts`, `questionCount`, `quizInstructions`, `quizPrompt`, `cleanQuestions`). Fake `generate` answers quiz prompts (they start with `Quiz topics:`) with 2 good questions per excerpt + one of each bad kind.
- `src/cards/` - flashcards (Phase 5 step 3): see Status above; pure `generation.ts` (`pickExcerpts`, `cardCount`, `cardInstructions`, `cardPrompt`, `cleanCards`).
- `src/queue/add-again.ts` - `addAgain()`: add a job whose id is the thing's id, removing last time's finished/failed job first (BullMQ ignores add() for a kept id).
- `src/topics/` - `TopicsController` `GET /topics/:id`; `selectTopics()` (`topic-queries.ts`, shared with documents: pages, chunk count, cards status and count, user-scoped); `TopicsService.group(title, chunks, vectors)`; pure `grouping.ts` (prompt with ~400-char previews, `cleanGrouping`, `assignChunks`, `finalizeTopics`). Schema `topicGroupingSchema` lives in core (loose on purpose, the server trims; `z.strictObject` because Groq needs `additionalProperties: false`). `DocumentsService`: `topicCount` via `db.$count` (a hand-written `sql` subquery lost table qualifiers), `get` returns `DocumentDetailDto` with topics (page range, chunk count).
- **Tests and AI:** every e2e app comes from `test/create-app.ts` (`FakeModel` for `default`). `vitest.config.ts` env: `QUEUE_PREFIX=test`, `INGESTION_RECOVERY=off` (tests share the dev database), fake `GEMINI_API_KEY`, empty fallback keys.
- `src/common/all-exceptions.filter.ts` - every error becomes `{ statusCode, error, message, errorCode? }`; Postgres `23505` -> 409; unknown errors logged, 500 generic.
- `src/types/authentication.d.ts` - `AuthenticationTypes` augmentation (`user: PublicUser`, `refreshTokens: false`).
- New feature = its own module under `src/<feature>/` (`bunx nest g module <name>`). Routes are protected by default; mark public ones with `@Public()`. Validate bodies with `@Body({ schema })` and a `core` schema.
- Read `server/AGENTS.md` for NestJS 12 specifics (newer than training data; first-party packages to prefer).

### client (`client/src`)

```
app/                    route files only (page.tsx, layout.tsx, loading.tsx, ...); (auth)/ = login + register, (app)/ = logged-in pages with the sidebar (/ Today, /ask, /documents, /topics/[id], /topics/[id]/study, /quizzes, /quizzes/[id])
components/<page>/      UI, one folder per page (home/ = Today, ask/, documents/, topics/ = topic page + study mode, quizzes/, shared/ = SourceDialog (excerpt behind a p.N tag), login/, register/)
components/ui/          shared design-system pieces from Figma: Button (+ buttonClasses for Links; variants incl. danger), TextField, TextArea, PasswordField, FormAlert, Logo, CardStack, Dialog (native <dialog>), StatusBadge, MaskIcon, Citation (yellow [p.N] button)
components/layout/      app shell: Sidebar (server) with SidebarNav + SidebarUser (client); PageContainer (padding + 1104px column; /ask does not use it, it is full height)
components/providers/   app-wide wrappers (QueryProvider, used in app/layout.tsx)
services/               every API call; api.ts = shared axios instance `api`, getErrorMessage(); auth.ts, documents.ts, chat.ts (ChatMessage type, getChunk, readChatError), cards.ts (getTopic + cards CRUD, generate, report), quizzes.ts
actions/                Server Actions ('use server'); auth.ts = login/register/logout (set/delete the session cookie)
hooks/queries/          useQuery hooks (reads), one per file: use-me.ts, use-documents.ts (polls every 2 s while a document is processing), use-document.ts (one document + topics), use-chunk.ts (source text), use-topic.ts (polls every 2 s while cards are generating), use-cards.ts, use-quizzes.ts, use-quiz.ts
hooks/use-ask-chat.ts   useChat() for /api/chat (streaming conversation, not a cached read; data parts checked with core schemas; 401 -> endSession())
hooks/mutations/        useMutation hooks (writes), one per file: use-login.ts, use-register.ts, use-logout.ts, use-upload-document.ts, use-paste-notes.ts, use-rename-document.ts, use-delete-document.ts, use-find-topics.ts, card hooks (use-generate/create/update/delete/report-card.ts, shared refresh-cards.ts), use-create-quiz.ts (puts the new quiz in the cache, navigates), use-submit-answer.ts (writes the grade into the cached quiz)
lib/                    setup that is not UI or API: config.ts (API_URL, SESSION_COOKIE), query-client.ts, next-path.ts, check-upload.ts, to-paragraphs.ts
proxy.ts                page guard + forwards /api/* to NestJS with the cookie's token as Bearer
public/icons/           SVGs downloaded from Figma
```

- **Auth (client):** the JWT lives only in the httpOnly cookie `sb_session` (SameSite=Lax, maxAge = token TTL), set by the Server Actions in `actions/auth.ts`. Browser code never sees the token. The browser calls `/api/...` on :3000; `proxy.ts` rewrites to `API_URL` and sets `Authorization: Bearer <cookie>` (strips the browser's own Cookie/Authorization). `proxy.ts` only checks the cookie exists (optimistic); NestJS verifies it. A 401 from any query runs `logoutUser()` + full reload of `/login` (`lib/query-client.ts`). Server Actions return `{ ok, message }` instead of throwing (Next hides thrown messages in production); `services/auth.ts` turns that back into a throw.
- **Design:** use the `@theme` tokens in `globals.css` (`bg-pen`, `text-ink-secondary`, `border-line-strong`, `rounded-sm/md/lg/xl`, `text-h1/h2/h3/body/body-sm/label/caption/display/notes`, `font-heading`, `font-notes` = Source Serif 4 for text quoted from notes), never raw hex or Tailwind's default palette. Highlighter yellow (`bg-marker`) is reserved for content from the student's notes (citations). Primary button = one per view. Icons: download from Figma into `public/icons/`, render with `next/image`; where one icon needs several colours, use it as a CSS mask with `bg-current` (`components/ui/mask-icon.tsx`). Figma's SVG exports can mix stroke colours; check them.
- **Forms:** React Hook Form + `zodResolver(<core schema>)`, `noValidate` and `method="post"` on the `<form>` (a submit before hydration must never put a password in the URL).

- Read `client/AGENTS.md`: this Next.js is newer than training data; check `node_modules/next/dist/docs/` before writing Next code. Notable: `middleware.ts` is now `proxy.ts`; `cacheComponents` is on, so uncached server fetches need `<Suspense>`.
- `next.config.ts` has `transpilePackages: ['core']` and `experimental.proxyClientMaxBodySize: '21mb'` (the proxy silently cuts request bodies above the limit; default 10 MB).
- **Overlays:** modals use `components/ui/dialog.tsx` (native `<dialog>` + `showModal()`); small menus use the Popover API (`popover` + `popoverTarget`) with CSS anchor positioning (see `row-menu.tsx`). A scroll container that holds `sr-only` text needs `relative`, or the absolute text widens the page.

## Conventions

- Data flow in Client Components: component -> hook (`hooks/queries` or `hooks/mutations`) -> service (`services/<area>.ts`) -> `api` (axios) -> NestJS. Never keep API results in `useState`. Server Components may call services directly.
- Services are plain async functions that **throw** on failure and validate responses with the `core` schema (`schema.parse(data)`). Show errors with `getErrorMessage(err)`.
- Components hold no fetch code and no API constants. Hooks only in Client Components (`'use client'`).
- `getQueryClient()` returns a new client per request on the server and one shared client in the browser. Defaults: `staleTime` 1 minute; retry network/5xx errors twice, never 4xx.
- Import with `@/...` inside client. Relative imports in server and core end in `.ts`.
- File names: kebab-case (`api-status.tsx`, `use-health.ts`).
- Env: `server/.env` (DATABASE_URL, REDIS_URL, PORT, WEB_ORIGIN, JWT_SECRET, JWT_TTL, optional STORAGE_DIR, MODELS_DIR, RERANKER_MODEL, GEMINI_API_KEY (required), GEMINI_MODEL, GROQ_API_KEY, GROQ_MODEL, OPENROUTER_API_KEY, OPENROUTER_MODEL, QUEUE_PREFIX, INGESTION_RECOVERY) and `client/.env` (NEXT_PUBLIC_API_URL, read only by the Next server and `proxy.ts`), each copied from the `.env.example` beside it. Never put a secret in a `NEXT_PUBLIC_` variable.
- TypeScript `~7.0.2` in every package; keep them on one version. Lint with oxlint in both apps (typescript-eslint does not support TS 7.0).
- Postgres: Docker container `studybuddy-postgres` (image `pgvector/pgvector:pg19-trixie`), host port **5433**, dev credentials `studybuddy`/`studybuddy`, data in the `postgres-data` volume. The Windows PostgreSQL 19 service on 5432 is NOT used by this project (it has no pgvector).

## Commands

Use Bun, not npm. `bun install` at the root; run everything else inside the package folder.

| Where | Command | What it does |
| --- | --- | --- |
| server | `bun run dev` | API on :3001, restarts on save |
| server | `bun run typecheck` / `lint` | tsc / oxlint |
| server | `bun run test` / `test:e2e` | Vitest unit (`src/**/*.spec.ts`) / e2e (`test/**/*.e2e-spec.ts`) |
| server | `bun run db:create` | Create the `studybuddy` database if missing |
| server | `bun run eval` | Search evaluation: hit rate@5 on 30 questions (`--reingest` after chunking/embedding changes) |
| server | `bun run db:ping` | Check the Postgres connection |
| server | `bun run db:generate` / `db:migrate` / `db:studio` | Drizzle migrations and browser |
| server | `bunx nest g module <name>` | Generate a NestJS module/controller/service |
| client | `bun run dev` | Next.js on :3000 |
| client | `bun run typecheck` / `lint` / `build` | `next typegen` + tsc / oxlint / production build |
| core | `bun run typecheck` | Type-check the shared package |
| root | `docker compose up -d` | Start Redis |
| any package | `bun add <pkg>` / `bun add -d <pkg>` | Add a dependency to that package |

Before calling a change done, run typecheck and lint in every package you touched, `bun run test` in server, and `bun run build` in client for client changes. Stop any dev servers you started.
