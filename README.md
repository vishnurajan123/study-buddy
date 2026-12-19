# Study Buddy

Upload your lecture PDFs and notes; Study Buddy answers questions from them with page citations, writes flashcards and quizzes from them, and schedules what to review each day.

**Live demo:** https://web-production-252bb66c.up.railway.app. Press **Try the demo** on the login page: a shared account with two documents, cards, a few days of review history and a weak topic. Or create your own account and upload a PDF. The demo runs on a 30-day Railway trial, so the link stops working when the trial ends.

![Study Buddy: the demo account, a cited answer with its source, and a review card](docs/images/demo.gif)

## What it does

- **Documents:** upload PDF, Word or text files (or paste notes). Each one is split into excerpts, embedded for search and grouped into topics (up to 15; usually 5 or more, fewer for short notes).
- **Ask your notes:** answers come only from your documents, stream word by word, and carry yellow page tags. A tag opens the exact excerpt the claim came from. A question your notes don't cover gets "not in your notes" instead of a guess.
- **Flashcards:** made per topic on demand, each tied to the page it came from. You can edit, add or report cards.
- **Quizzes:** multiple choice and true/false questions from 1 to 5 topics, with an explanation and the source page after each answer.
- **Review:** spaced repetition (SM-2). Grading a card Forgot, Hard, Good or Easy sets when it comes back; due cards first, then up to 20 new ones a day.
- **Mastery:** every review and quiz answer moves a per-topic score. A topic under 60% after 3 answers gets extra review cards and an easier 5-question practice quiz from its own excerpts.
- **Today:** cards due, topic mastery, daily streak, last quiz, newest documents.

| Today | Ask your notes | Review |
| --- | --- | --- |
| ![Today page](docs/images/today.png) | ![Cited answer with its source excerpt](docs/images/ask.png) | ![Review card with grade buttons](docs/images/review.png) |

## How it works

```mermaid
flowchart LR
  browser["Browser"] -->|"pages and /api/*"| web["Next.js 16 web<br/>proxy.ts adds the token"]
  web -->|"REST, streamed chat"| api["NestJS 12 API on Bun"]
  api --> pg[("Postgres 19 + pgvector<br/>excerpts, embeddings, cards, reviews")]
  api --> redis[("Redis<br/>BullMQ job queues")]
  api --> files[("File storage<br/>uploaded documents")]
  api --> local["Models inside the API<br/>bge-small embeddings<br/>mxbai reranker"]
  api -->|"answers, topics, cards, quizzes"| llm["Hosted LLMs<br/>Groq, Gemini, OpenRouter"]
```

- **Login:** the JWT lives in an httpOnly cookie. The browser never sees it; `proxy.ts` (Next.js) forwards `/api/*` calls to NestJS with the token as a Bearer header. Every API route needs a valid token unless marked public, and every query is scoped to the signed-in user.
- **Upload:** the file is stored, a queue job does the slow work in the background, and the page polls until it is ready:

```mermaid
flowchart LR
  up["Upload"] --> ex["Extract text per page<br/>(unpdf, mammoth)"] --> cl["Remove repeated<br/>headers and footers"] --> ch["Split into excerpts<br/>480 tokens, 50 overlap"] --> em["Embed each excerpt<br/>(384 numbers)"] --> tp["One LLM call names topics;<br/>excerpts join the closest"]
```

- **A question:** follow-ups are rewritten into a standalone question, then:

```mermaid
flowchart LR
  q["Question"] --> v["Vector search<br/>top 20"] & k["Keyword search<br/>top 20"]
  v & k --> f["Merge the two lists<br/>(reciprocal rank fusion)"] --> r["Reranker scores<br/>the top 10"]
  r -->|"best score under 0.03"| no["Not in your notes<br/>(no LLM call)"]
  r -->|"otherwise"| ans["LLM answers from the top 5,<br/>citing pages; streamed"]
```

- **Cards and quizzes:** the LLM gets a topic's excerpts and must return each card or question with a short quote from them. The server finds that quote in the excerpt and takes the page number from where it sits. A quote it can't find means the item is dropped.

## How it stays accurate

An app that answers from a student's notes is only useful if it doesn't invent things, so most of the work went into checking that. Every number here was measured; the method and raw results are in the phase docs linked below.

- **Answers only from your notes.** The model sees just the five best excerpts and is told to answer only from them and to cite a page for every claim. Questions the notes clearly don't cover never reach the model: the reranker's best score decides, and below the cut the app says so.
- **Search is measured, not guessed.** `bun run eval` asks 30 questions with known answer pages across three Wikipedia PDFs and checks where the right page lands.
- **Pages come from the text, not the model.** Early on, 7 of 50 generated questions cited the neighbouring page: an excerpt can span two pages and the model guessed. Now the page is computed from the quote's position, using the page breaks stored with each excerpt.
- **Bad model output never reaches the UI.** Every topic list, card and quiz the model writes is checked against a schema; a malformed one is retried once, then dropped, and the tests feed it broken JSON on purpose.
- **Reference lists are kept out.** Excerpts dense with citation markers (DOIs, ISBNs, "Retrieved", "et al.") get no topic, so no cards or questions ask about them, but they stay searchable.

| What | Result | Details |
| --- | --- | --- |
| Right page in the top 5 search results | 93% (28/30); Phase 4 baseline, vector search alone: 83% | [Phase 4](docs/phase-4-chat.md), step 4 |
| Right page ranked first | 83% (25/30); Phase 4 baseline, vector search alone: 57% | same |
| Unrelated questions refused without a model call | 6/6 | [Phase 4](docs/phase-4-chat.md), checkpoint |
| Citations that open the right excerpt | 20/20 | same |
| Citations whose excerpt supports the claim (read by hand) | 19/20 | same |
| Generated questions answerable from the page they cite | 48/50, 0 wrong pages (two independent AI reviewers reading the cited pages) | [Phase 5](docs/phase-5-cards-quizzes.md), checkpoint |
| Routes where user B can reach user A's data | 0; the test fails if a new route has no line in it | [Phase 7](docs/phase-7-quality-deploy.md), step 1 |
| Tests | 172 unit, 82 end-to-end | `bun run test`, `bun run test:e2e` |

### Fitting it in 1 GB

The two local models (embeddings and reranker) peaked at 1,556 to 1,686 MB with ONNX Runtime's defaults, too much for any free or trial host. Turning off ONNX Runtime's memory pool, running one model at a time and using smaller batches brought the worst case (two uploads and two chat questions at once) to 679 MB inside a 1 GB container. On Railway the API sits at 555 MB. The cost: the reranker scoring one excerpt per run lowered "ranked first" from 90% to 83%. Details: [Phase 7](docs/phase-7-quality-deploy.md), step 4.

### Live numbers (Railway, 2026-12-19)

- A 10-page PDF is ready (text, excerpts, embeddings, topics) in about 7 s.
- The first word of an answer arrives in 2.1 to 3.3 s.
- A new user signs up, uploads a PDF, makes cards and finishes a review round in under a minute: 34 s at desktop width, 43 s at phone width ([Phase 7](docs/phase-7-quality-deploy.md), step 8).

## Limits

- The hosted models are free tiers. Groq allows about 3 chat questions or 1 quiz a minute; Gemini often runs out of its daily quota. When a model fails, the next one answers, but a slow failure adds waiting time.
- Scanned PDFs (images of text) are not supported; pages need selectable text.
- Generated questions are good, not perfect: in one checkpoint, 2 of 10 practice questions had a problem (a wrong option overlapping the right one, an answer the notes revise later).
- 30 eval questions is a small set: one question moves the hit rate by 3 points.

## Tech stack

```
client/   Next.js 16.5 (App Router), React 19, Tailwind v4, TanStack Query, React Hook Form   :3000
server/   NestJS 12 (ESM) run directly by Bun; Drizzle + Postgres, BullMQ, Vitest, @nestjs/ai     :3001/api
core/     Zod schemas shared by client and server (request and response shapes)
```

- **Database:** Postgres 19 with pgvector (HNSW index on embeddings) and full-text search (`tsvector`, GIN index).
- **AI:** `Xenova/bge-small-en-v1.5` for embeddings and `mixedbread-ai/mxbai-rerank-xsmall-v1` for reranking, both run in the API with transformers.js; Groq (gpt-oss), Gemini and OpenRouter through the AI SDK. Chat answers, cards and quizzes try Groq, then Gemini, then OpenRouter; topics start with the first provider that has a key (Gemini when set), with the others as fallbacks.
- **Deploy:** two Docker images (`Dockerfile.api`, `Dockerfile.web`), Railway for web, API, Postgres and Redis, GitHub Actions for typecheck, lint, tests and image builds.
- **Repo:** a Bun workspace with one `bun.lock` and one hoisted `node_modules` (`bunfig.toml` sets `linker = "hoisted"`). Every package uses TypeScript `~7.0.2`; linting is oxlint, since typescript-eslint does not support TypeScript 7.0 yet.

Built as a learning project from a written spec and a 12-week plan: [Study-Buddy-SRS-and-Implementation-Plan.md](Study-Buddy-SRS-and-Implementation-Plan.md). Deviations from it: Bun instead of pnpm + Turborepo, oxlint instead of ESLint, the design system built from the Figma file instead of shadcn/ui, and a smaller reranker than planned because it measured better.

## Project docs

One walkthrough per phase, written to explain each decision:

- [Phase 1: backend auth](docs/phase-1-auth.md) (guards, JWT, migrations)
- [Phase 2: client auth](docs/phase-2-client-auth.md) (httpOnly cookie, proxy, Server Actions)
- [Phase 3: ingestion](docs/phase-3-ingestion.md) (uploads, queues, text extraction, embeddings, topics)
- [Phase 4: chat](docs/phase-4-chat.md) (vector and keyword search, fusion, reranker, streaming, citations, eval)
- [Phase 5: cards and quizzes](docs/phase-5-cards-quizzes.md) (generation, quote-located pages)
- [Phase 6: review](docs/phase-6-review.md) (SM-2, mastery, review queue, dashboard)
- [Phase 7: quality and deploy](docs/phase-7-quality-deploy.md) (security sweep, error screens, 375 px, Docker, memory, demo account, Railway)
- [What every file is for](docs/project-files.md)

## First run

Prerequisites: Bun and Docker Desktop (running). Postgres with pgvector runs in Docker; no local Postgres needed.

```bash
bun install                                   # at the repo root
docker compose up -d                          # Postgres + pgvector (:5433) and Redis; creates the studybuddy database
cp server/.env.example server/.env            # DATABASE_URL already points at the Docker Postgres
cp client/.env.example client/.env
# add a random JWT_SECRET to server/.env (writes it straight to the file, never printed):
bun -e "require('fs').appendFileSync('server/.env', '\nJWT_SECRET=' + require('crypto').randomBytes(48).toString('base64url') + '\n')"
cd server && bun run db:migrate && cd ..      # create the tables
```

Then open `server/.env` and add at least one model key: `GROQ_API_KEY` (free at console.groq.com) is the one the app tries first. The API refuses to start without any.

In two terminals:

```bash
cd server && bun run dev      # API on :3001, restarts on save; the two local models download on first use
cd client && bun run dev      # web on :3000
```

Check it works:

```bash
curl http://localhost:3001/api/health       # {"status":"ok","service":"api","time":"..."}
curl -i http://localhost:3001/api/auth/me   # 401: protected route, no token
cd server && bun run db:ping                # prints the Postgres version if server/.env is right
```

Open http://localhost:3000: you are sent to the login page. Create an account, upload a PDF on Documents, and ask a question on Ask your notes once it shows Ready.

## Production build (Docker)

Two images, built from the repo root: `Dockerfile.api` (NestJS on Bun, both AI models inside) and `Dockerfile.web` (Next.js standalone). To run them locally with the API held to 1 GB and 2 CPUs, as on the host:

```bash
docker compose -f docker-compose.prod.yml up -d --build    # site on http://localhost:3100
docker compose -f docker-compose.prod.yml down
```

It takes the API keys and `JWT_SECRET` from `server/.env`. The web container needs `API_URL` (where the API is) at run time. Deploying to Railway (services, variables, cost, what happened): [docs/phase-7-quality-deploy.md](docs/phase-7-quality-deploy.md), step 6.

## Commands

Run `bun install` at the root; run everything else inside the package folder.

| Where | Command | What it does |
| --- | --- | --- |
| server | `bun run dev` | NestJS on :3001, restarts on save |
| server | `bun run typecheck` / `lint` | tsc, oxlint |
| server | `bun run test` / `test:e2e` | Vitest unit tests / end-to-end tests (need Postgres and Redis running) |
| server | `bun run db:ping` | Check the Postgres connection |
| server | `bun run eval [--reingest]` | Search evaluation: how often the right page is in the top 5 results (see `server/eval/README.md`) |
| server | `bun run db:generate` / `db:migrate` | Drizzle migrations |
| server | `bun run db:migrate:deploy` | Apply migrations without dev tools (the Docker image runs this) |
| server | `bun run models:download` | Download both local AI models into `server/models` |
| server | `bun run demo:seed [--reset]` | Create the shared demo account named by `DEMO_EMAIL` ("Try the demo" on the login page) |
| server | `bunx nest g module <name>` | Generate a NestJS module/controller/service |
| client | `bun run dev` | Next.js on :3000 |
| client | `bun run typecheck` / `lint` / `build` | tsc, oxlint (Next.js + React + a11y rules), production build |
| core | `bun run typecheck` | Type-check the shared package |
| any package | `bun add <pkg>` / `bun add -d <pkg>` | Add a dependency to that package |
