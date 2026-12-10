# Study Buddy - SRS and Implementation Plan

Version 1.0 · 2026-12-06

---

## 1. Introduction

Study Buddy is a web app that turns a student's own lecture PDFs and notes into cited answers, flashcards and quizzes, then schedules review around the topics the student keeps getting wrong. It is built mainly as a learning project: a React Native developer learning web frontend, backend, databases and applied AI by shipping one complete product over 12 weeks.

### 1.1 Purpose

This document has two parts:

- **Part A, Software Requirements Specification (sections 1 to 8):** what the system must do and how well.
- **Part B, Implementation and learning plan (sections 9 to 15):** the tech stack, the build order, and what you learn in each phase.

### 1.2 Scope

In scope for version 1:

- Upload PDFs, DOCX, TXT or pasted notes
- Chat with your notes, with page citations (RAG)
- "Explain like I'm new" mode
- AI-generated flashcards and quizzes
- Spaced repetition review and weak-topic tracking
- Progress dashboard

Out of scope for version 1: mobile app, sharing decks, classrooms, payments, social login, scanned-PDF OCR.

### 1.3 Learning goal

By the end of the project you should be able to explain and build, without a tutorial:

1. A Next.js web app with routing, server and client components, forms and auth
2. A NestJS REST API with modules, dependency injection, validation, guards and background jobs
3. A PostgreSQL schema with migrations, relations and indexes, queried through Drizzle
4. A RAG pipeline: chunking, embeddings, vector and keyword search, reranking, grounded generation
5. Structured AI output validated with Zod, and a fallback across free AI providers
6. A deployed full-stack app with a README that shows measured AI accuracy

### 1.4 How to read this document

Requirements have IDs (FR-1, NFR-1) so tasks and commits can reference them. Terms you may not know from React Native are explained in the Glossary (section 14).

---

## 2. Overall description

Study Buddy is a standalone web app for one student at a time, running entirely on free software and free AI tiers.

### 2.1 Users

| User | Goal | Typical use |
| --- | --- | --- |
| Student (only role in v1) | Understand and remember course material before exams | Uploads 1 to 10 PDFs per course, asks questions, reviews cards for 15 to 30 minutes a day |

### 2.2 Operating environment

- **Client:** any modern desktop or mobile browser (Chrome, Safari, Firefox, Edge)
- **Server:** Node.js LTS (22 or newer), PostgreSQL 16+ with the pgvector extension, Redis 7+
- **Local development:** Docker Compose runs Postgres and Redis; the web app and API run with `pnpm dev`

### 2.3 Constraints

- **C-1 Cost:** every AI service and library must be free. No paid API keys.
- **C-2 Stack:** Next.js, NestJS, PostgreSQL, Drizzle ORM, Vercel AI SDK, TypeScript everywhere.
- **C-3 Free-tier limits:** the app must keep working when one AI provider rate-limits it (HTTP 429).
- **C-4 Privacy:** Google may use Gemini free-tier prompts to improve its products. Only the student's own study material is sent; the upload page says so.

### 2.4 Assumptions

- You have about 10 to 15 hours a week. The 12-week plan is sized for that; adjust it if you have more or less.
- Uploaded PDFs contain selectable text. Scanned PDFs are detected and rejected in v1.
- Course material is mainly in English. The keyword search and the embedding model are English-tuned.

---

## 3. Functional requirements

The 24 requirements below define version 1. "Must" items are the MVP; "Should" items come after the MVP loop works; "Could" items are stretch goals.

| ID | Area | Requirement | Priority |
| --- | --- | --- | --- |
| FR-1 | Auth | User can register and log in with email and password | Must |
| FR-2 | Auth | Protected pages and API routes reject requests without a valid token | Must |
| FR-3 | Documents | User can upload PDF, DOCX or TXT files up to 20 MB, or paste notes | Must |
| FR-4 | Documents | System extracts text page by page and keeps page numbers | Must |
| FR-5 | Documents | Upload processing runs in the background; the UI shows status (processing, ready, failed) | Must |
| FR-6 | Documents | System detects pages with no extractable text and tells the user | Must |
| FR-7 | Documents | User can list, rename and delete documents; deleting removes all derived data | Must |
| FR-8 | Topics | System groups each document's content into 5 to 15 named topics | Must |
| FR-9 | Chat | User can ask questions; answers come only from their documents | Must |
| FR-10 | Chat | Every answer cites source pages as [p.N]; clicking a citation shows the source text | Must |
| FR-11 | Chat | If the notes do not contain the answer, the system says so instead of guessing | Must |
| FR-12 | Chat | Answers stream token by token | Must |
| FR-13 | Chat | User can switch on "Explain like I'm new" for simpler answers with an analogy | Must |
| FR-14 | Chat | Follow-up questions use conversation context | Should |
| FR-15 | Flashcards | System generates flashcards per topic, each linked to a source page | Must |
| FR-16 | Flashcards | User can edit, delete and add cards; user can report a wrong card | Must |
| FR-17 | Quiz | User can generate a quiz (MCQ and true/false) for chosen topics | Must |
| FR-18 | Quiz | Quiz is graded instantly with an explanation and source page per question | Must |
| FR-19 | Review | System schedules cards with the SM-2 algorithm and shows a daily review queue | Must |
| FR-20 | Review | System keeps a mastery score (0 to 1) per topic, updated after every answer | Must |
| FR-21 | Review | Topics with mastery below 0.6 get extra review and new generated questions | Must |
| FR-22 | Dashboard | User sees mastery per topic, cards due today and a daily streak | Should |
| FR-23 | Quiz | Timed exam mode mixing all topics, weighted toward weak ones | Could |
| FR-24 | Chat | Read-aloud of explanations using a free text-to-speech engine | Could |

---

## 4. Non-functional requirements

Accuracy matters more than speed here: a wrong flashcard teaches a wrong fact. The targets below are starting points for a single-user learning project; measure them and adjust.

| ID | Category | Requirement | How to check |
| --- | --- | --- | --- |
| NFR-1 | Accuracy | At least 90% of generated questions are answerable from the cited page | Manual check of 50 sampled questions |
| NFR-2 | Accuracy | Correct page appears in the top 5 retrieved chunks for at least 80% of test questions (hit rate@5) | Evaluation script, 30 test questions |
| NFR-3 | Accuracy | No card or answer cites a page that was not in the retrieved context | Automated citation check on every response |
| NFR-4 | Performance | First streamed token of a chat answer appears within 3 seconds | Browser network tab |
| NFR-5 | Performance | A 50-page PDF is fully processed within 2 minutes | Job timing logs |
| NFR-6 | Reliability | If the primary AI provider fails, the next provider answers without user action | Disable the Gemini key and retry |
| NFR-7 | Reliability | Malformed AI output never reaches the UI | Zod validation plus one retry, then skip and log |
| NFR-8 | Security | Passwords hashed with argon2, bcrypt or scrypt (implemented: scrypt via `@nestjs/authentication`, see `docs/phase-1-auth.md`); JWT secrets and API keys only in environment variables | Code review; `.env` in `.gitignore` |
| NFR-9 | Security | A user can only read and change their own documents, cards and answers | API tests with two users |
| NFR-10 | Security | Uploads restricted by type and size; files stored outside the web root | Upload a 25 MB file and an .exe |
| NFR-11 | Cost | Total AI cost is zero; normal daily use by one user stays within free-tier limits | Provider dashboards for one week |
| NFR-12 | Maintainability | TypeScript strict mode; shared Zod schemas used by both web and API | `tsc --noEmit` passes in CI |
| NFR-13 | Usability | Every page works on a 375 px wide phone screen | Browser device toolbar |
| NFR-14 | Testability | Unit tests for SM-2, chunking and citation check; at least one end-to-end API test per module | `pnpm test` in CI |

---

## 5. System architecture

The browser talks only to the NestJS API. The API handles fast requests itself and pushes slow work (PDF processing, card generation) onto a Redis queue, where a worker picks it up. Both the API and the worker read and write PostgreSQL, run local models through Transformers.js, and call LLMs through one `LlmModule` built on the Vercel AI SDK.

```mermaid
flowchart LR
  B["Browser<br/>Next.js web app"] -->|"REST + JWT<br/>useChat stream"| A["NestJS API"]
  A -->|Drizzle| P[("PostgreSQL<br/>+ pgvector")]
  A -->|enqueue job| R[("Redis<br/>BullMQ queue")]
  R --> W["Worker<br/>parse, chunk, embed, generate"]
  W -->|Drizzle| P
  A --> T["Transformers.js<br/>embeddings + reranker (local)"]
  W --> T
  A --> L["LlmModule<br/>Vercel AI SDK"]
  W --> L
  L --> G["Gemini Flash<br/>(primary)"]
  L -. "on 429 / error" .-> Q["Groq<br/>(fallback 1)"]
  L -. "on 429 / error" .-> O["OpenRouter :free<br/>(fallback 2)"]
```

### 5.1 Monorepo layout

```
apps/
  web/        Next.js (App Router)
  api/        NestJS (API + BullMQ worker)
packages/
  db/         Drizzle schema + migrations
  shared/     Zod schemas + types used by web AND api
docker-compose.yml   Postgres (pgvector image) + Redis
```

### 5.2 NestJS modules

| Module | Responsibility |
| --- | --- |
| `AuthModule` / `UsersModule` | Register, login, JWT, guards |
| `DocumentsModule` | Upload, status, rename, delete; enqueues ingestion jobs |
| `IngestionModule` (worker) | Parse, chunk, embed, topic grouping |
| `RagModule` | Query rewrite, hybrid search, rerank, gate, streamed answer, citation check |
| `CardsModule` / `QuizModule` | Structured generation, validation, grading |
| `ReviewModule` | SM-2 scheduler, mastery, weak-topic trigger, review queue |
| `LlmModule` | One service wrapping the Vercel AI SDK with provider fallback |
| `EmbeddingsModule` | Transformers.js embedding and reranker models, loaded once |

### 5.3 Chat request flow

1. Browser sends the message history to `POST /api/chat` via `useChat`.
2. `RagModule` rewrites the latest question, runs vector + keyword search, merges and reranks.
3. If nothing relevant is found, it replies "not in your notes" without calling the LLM.
4. Otherwise `streamText` generates the answer from the top 5 chunks, streamed back to the browser.
5. `onFinish` checks every [p.N] citation against the retrieved pages and logs mismatches.

---

## 6. Data model

Ten PostgreSQL tables, defined in Drizzle in `packages/db`. The two that carry the AI features are `chunks` (the search index for RAG) and `card_reviews` (the memory of what the student knows).

| Table | Key fields | Purpose |
| --- | --- | --- |
| `users` | id, email, password_hash, created_at | Accounts |
| `documents` | id, user_id, title, file_path, page_count, status (`processing`, `ready`, `failed`), error | One row per upload |
| `chunks` | id, document_id, topic_id, page_start, page_end, text, embedding `vector(384)`, tsv `tsvector` | Text pieces for search; pages power citations |
| `topics` | id, document_id, name, summary | AI-generated topic groups |
| `cards` | id, topic_id, chunk_id, front, back, source_page, created_by (`ai`, `user`), reported | Flashcards |
| `card_reviews` | card_id, user_id, ease_factor, interval_days, repetitions, due_at, last_grade | SM-2 state per card |
| `quizzes` | id, user_id, topic_ids, score, created_at | One quiz attempt |
| `questions` | id, quiz_id, chunk_id, type, prompt, options `jsonb`, correct_index, explanation, source_page, difficulty | Generated quiz questions |
| `answers` | id, question_id, user_id, chosen_index, is_correct, answered_at | Answer history |
| `topic_mastery` | user_id, topic_id, mastery, attempts, updated_at | Drives the adaptive loop |

**Relations:** a user has many documents; a document has many topics and chunks; a topic has many cards; a card has one review state per user; a quiz has many questions; a question has many answers.

**Indexes:**

- HNSW index on `chunks.embedding` with `vector_cosine_ops` (vector search)
- GIN index on `chunks.tsv` (keyword search)
- `card_reviews (user_id, due_at)` (today's review queue)
- Foreign key indexes on every `*_id` column

**Deletes cascade:** deleting a document removes its chunks, topics, cards, reviews and questions (FR-7).

`vector(384)` matches the output size of `bge-small-en-v1.5`. Switching embedding models means changing this number and re-embedding every chunk.

### 6.1 Example Drizzle schema for `chunks`

```ts
import { pgTable, uuid, text, integer, vector, index, customType } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

export const chunks = pgTable('chunks', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').notNull().references(() => documents.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id'),
  pageStart: integer('page_start').notNull(),
  pageEnd: integer('page_end').notNull(),
  text: text('text').notNull(),
  embedding: vector('embedding', { dimensions: 384 }),
  tsv: tsvector('tsv').generatedAlwaysAs(sql`to_tsvector('english', text)`),
}, (t) => [
  index('chunks_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
  index('chunks_tsv_idx').using('gin', t.tsv),
]);
```

The first migration must run `CREATE EXTENSION IF NOT EXISTS vector;`.

---

## 7. API endpoints and external interfaces

The NestJS API exposes a REST interface under `/api`, authenticated with a JWT in the `Authorization: Bearer` header (or an httpOnly cookie). Every route except register and login requires it (FR-2).

| Method | Path | Purpose | FR |
| --- | --- | --- | --- |
| POST | `/auth/register` | Create account | FR-1 |
| POST | `/auth/login` | Return JWT | FR-1 |
| GET | `/auth/me` | Current user | FR-2 |
| POST | `/documents` | Upload file (multipart) or pasted text; queues processing job | FR-3, FR-5 |
| GET | `/documents` | List documents with status | FR-5, FR-7 |
| GET | `/documents/:id` | One document with topics | FR-8 |
| PATCH | `/documents/:id` | Rename | FR-7 |
| DELETE | `/documents/:id` | Delete with all derived data | FR-7 |
| POST | `/chat` | Streamed RAG answer (AI SDK UI message stream) | FR-9 to FR-14 |
| GET | `/chunks/:id` | Source text behind a citation | FR-10 |
| POST | `/topics/:id/cards/generate` | Queue flashcard generation | FR-15 |
| GET | `/cards?topicId=` | List cards | FR-16 |
| POST, PATCH, DELETE | `/cards`, `/cards/:id` | Add, edit, delete a card | FR-16 |
| POST | `/cards/:id/report` | Flag a wrong card | FR-16 |
| POST | `/quizzes` | Generate a quiz for given topics | FR-17 |
| POST | `/quizzes/:id/answers` | Submit an answer; returns correctness and explanation | FR-18 |
| GET | `/review/queue` | Today's due cards, weak topics weighted | FR-19, FR-21 |
| POST | `/review/:cardId` | Submit a grade from 0 to 5 | FR-19, FR-20 |
| GET | `/dashboard` | Mastery, due count, streak | FR-22 |

**External interfaces:**

- **AI providers** (through the Vercel AI SDK): Google Gemini (primary), Groq (fallback 1), OpenRouter free models (fallback 2). Model names live in environment variables.
- **Local models** (through Transformers.js, no network): `bge-small-en-v1.5` for embeddings, `bge-reranker-base` for reranking. Downloaded once from Hugging Face, then cached.
- **Redis:** job queue for BullMQ.
- **File storage:** local disk in development; a free object store when deployed.

---

## 8. AI and RAG requirements

One rule governs every AI feature: the model only sees chunks retrieved from the student's documents, never answers from general knowledge. RAG (retrieval-augmented generation) means "search first, then let the AI write from what was found".

### 8.1 Ingestion (runs as a background job)

1. Extract text per page with `unpdf`; drop headers and footers that repeat on most pages.
2. Split into chunks of about 500 tokens with 50 tokens of overlap; record `page_start` and `page_end`.
3. Embed each chunk locally with Transformers.js (`bge-small-en-v1.5`) and store the vector.
4. Send short previews of all chunks to the LLM once; it returns 5 to 15 named topics as structured output.

### 8.2 Retrieval and answer (chat)

1. **Rewrite:** turn a follow-up ("what are its drawbacks?") into a standalone search query using chat history.
2. **Hybrid search:** top 20 by vector similarity plus top 20 by PostgreSQL full-text search, both limited to the user's documents.
3. **Merge** with Reciprocal Rank Fusion.
4. **Rerank** the merged list with the local cross-encoder; keep the top 5.
5. **Gate:** if the best rerank score is below a tuned threshold, reply that the notes do not cover it, without calling the LLM (FR-11).
6. **Generate** with `streamText`, chunks tagged with page numbers, every claim cited as [p.N].
7. **Check citations** in `onFinish`: any page not in the retrieved set is flagged and logged (NFR-3).

Reciprocal Rank Fusion gives each chunk a score from its position in each result list (rank starts at 0):

```
score(chunk) = sum over lists of 1 / (60 + rank(chunk))
```

Example hybrid retrieval in Drizzle:

```ts
const distance = cosineDistance(chunks.embedding, queryVec);

const vecHits = await db.select({ id: chunks.id }).from(chunks)
  .where(inArray(chunks.documentId, docIds))
  .orderBy(distance).limit(20);

const q = sql`plainto_tsquery('english', ${question})`;
const kwHits = await db.select({ id: chunks.id }).from(chunks)
  .where(and(inArray(chunks.documentId, docIds), sql`${chunks.tsv} @@ ${q}`))
  .orderBy(sql`ts_rank(${chunks.tsv}, ${q}) desc`).limit(20);

// RRF merge, rerank with Transformers.js, keep top 5, send to LLM
```

RAG system prompt:

```text
You are a study tutor. Answer ONLY from the CONTEXT below.
Cite every claim as [p.N] using the page tags in CONTEXT.
If the CONTEXT does not contain the answer, say so. Do not use outside knowledge.
Mode: {normal | explain_like_new}
If explain_like_new: use short sentences, define every term, give one everyday analogy, max 150 words.
```

### 8.3 Structured generation (topics, flashcards, quizzes)

- Use `generateText` with `output: Output.object({ schema })`; the schema is a Zod schema from `packages/shared`. (`generateObject` is deprecated in current AI SDK versions.)
- On `NoObjectGeneratedError`, retry once; on a second failure, skip that chunk and log it (NFR-7).
- After validation, drop any item whose `sourcePage` is not one of the input pages.
- Generate one topic per call, not one card per call, to save free-tier quota.

Example shared schema and call:

```ts
// packages/shared/src/quiz.ts
export const QuizSchema = z.object({
  questions: z.array(z.object({
    type: z.enum(['mcq', 'true_false']),
    prompt: z.string(),
    options: z.array(z.string()).min(2).max(4),
    correctIndex: z.number().int(),
    explanation: z.string(),
    sourcePage: z.number().int(),
    difficulty: z.enum(['easy', 'medium', 'hard']),
  })),
});

// apps/api/src/quiz/quiz.service.ts
const { output } = await this.llm.withFallback((model) =>
  generateText({
    model,
    maxRetries: 1,
    output: Output.object({ schema: QuizSchema }),
    system: QUIZ_SYSTEM_PROMPT,
    prompt: formatChunksWithPages(chunks),
  }),
);
const pages = new Set(chunks.flatMap(c => range(c.pageStart, c.pageEnd)));
const valid = output.questions.filter(q => pages.has(q.sourcePage));
```

### 8.4 Provider fallback

- Order: Gemini Flash, then Groq `openai/gpt-oss-120b`, then an OpenRouter `:free` model.
- Set `maxRetries` to 0 or 1 so a 429 moves to the next provider quickly.
- Streaming chat can only fall back before the first token arrives.

```ts
// apps/api/src/llm/llm.service.ts
private readonly models: LanguageModel[] = [
  createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY })(process.env.GEMINI_MODEL!),
  createGroq({ apiKey: process.env.GROQ_API_KEY })('openai/gpt-oss-120b'),
  createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY })(process.env.OPENROUTER_FREE_MODEL!),
];

async withFallback<T>(fn: (model: LanguageModel) => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (const model of this.models) {
    try { return await fn(model); }
    catch (e) { lastErr = e; this.logger.warn(`Model failed, falling back: ${String(e)}`); }
  }
  throw lastErr;
}
```

### 8.5 Adaptive learning loop

**SM-2 per card.** After each review the student grades recall from 0 to 5. A grade of 3 or more counts as remembered: the interval becomes 1 day, then 6 days, then the previous interval times the ease factor. A grade below 3 resets repetitions and the interval to 1 day. The ease factor (EF, starting at 2.5) updates after every review with grade q:

```
EF' = max(1.3, EF + 0.1 - (5 - q) * (0.08 + 0.02 * (5 - q)))
```

**Mastery per topic** is a moving average that weights recent answers more:

```
mastery' = 0.7 * mastery + 0.3 * x      where x = 1 if correct, else 0
```

**Weak topics:** when mastery falls below 0.6, the review queue adds extra cards from that topic (weighted by 1 minus mastery), and the system generates 5 new questions from that topic's unused chunks at one difficulty level lower (FR-21).

---

## 9. Tech stack

About a third of this stack is already familiar from React Native: TypeScript, React, Tailwind-style styling, Zod, TanStack Query and Jest carry over almost unchanged. The new ground is the server side: NestJS, PostgreSQL, queues, Docker and the AI pipeline.

### 9.1 Frontend (apps/web)

| Tool | What it does | Closest thing in React Native | Why this choice |
| --- | --- | --- | --- |
| Next.js (App Router) | React framework: routing, server rendering, builds | Expo Router (file-based routes) | Industry standard for React on the web |
| React | UI components and hooks | Same; `div`/`p` instead of `View`/`Text` | You already know it |
| Tailwind CSS | Utility-class styling | NativeWind | Same class names you may already use |
| shadcn/ui | Copy-in accessible components | React Native Paper, but you own the code | Learn real web components, not a black box |
| TanStack Query | Server data fetching and caching | Same library | Zero new learning; focus elsewhere |
| React Hook Form + Zod | Forms and validation | Same libraries | Same as above |
| `@ai-sdk/react` (`useChat`) | Streaming chat state | A custom hook managing a socket | Handles streaming, messages and status for you |

### 9.2 Backend (apps/api)

| Tool | What it does | Closest thing in React Native | Why this choice |
| --- | --- | --- | --- |
| Node.js (LTS) | Runs JavaScript on the server | Metro runs your JS; Node runs it on a server | Same language end to end |
| NestJS | Structured API framework: modules, controllers, services, dependency injection | No equivalent; think "React Context providers, but for server classes" | Teaches architecture that large teams use |
| Passport + JWT | Login and route protection | You stored tokens in SecureStore; now you issue and verify them | Learn auth from the server side |
| class-validator or Zod pipes | Validate request bodies | Form validation, but on the server | Never trust client input |
| BullMQ + Redis | Background job queue | Background fetch tasks, but reliable and retryable | PDF processing must not block requests |
| Vercel AI SDK | One API for many LLM providers, structured output, streaming | No equivalent | Provider-agnostic; first-class Zod and Next.js support |
| Transformers.js | Runs embedding and reranker models locally in Node | On-device ML (TFLite, Core ML) | Free, no rate limits |
| unpdf | Extract PDF text per page | No equivalent | Page numbers needed for citations |

### 9.3 Data

| Tool | What it does | Closest thing in React Native | Why this choice |
| --- | --- | --- | --- |
| PostgreSQL | Relational database on a server | SQLite (expo-sqlite), but shared and multi-user | The default serious database |
| pgvector | Vector column type and similarity search in Postgres | No equivalent | RAG without a separate vector database |
| Drizzle ORM | Typed schema, queries and migrations | Drizzle also works with expo-sqlite | SQL-like, so you actually learn SQL |
| Redis | In-memory store used by BullMQ | MMKV, but on a server | Required by BullMQ |

### 9.4 Tooling and deployment

| Tool | What it does | Closest thing in React Native | Why this choice |
| --- | --- | --- | --- |
| pnpm + Turborepo | Monorepo with shared packages | Yarn workspaces | Share Zod schemas and types between web and API |
| Docker Compose | Runs Postgres and Redis locally with one command | A simulator, but for services | Same setup on every machine |
| Jest or Vitest, Supertest | Unit and API tests | Jest | Familiar testing style |
| GitHub Actions | Type-check and test on every push | EAS Build workflows | Free CI |
| Vercel (web), a free Node host (API), Neon or Supabase (Postgres with pgvector), Upstash (Redis) | Hosting | EAS / app stores | Free tiers exist; check each one's current limits before deploying |

### 9.5 AI providers (all free tiers)

| Provider | Role | Free-tier note |
| --- | --- | --- |
| Google Gemini (AI Studio) | Primary LLM | Flash models are free; Pro models are paid only. Free-tier prompts may be used to improve Google's products |
| Groq | Fallback 1 | About 30 requests per minute and 1,000 per day on `openai/gpt-oss-120b` |
| OpenRouter `:free` models | Fallback 2 | About 20 requests per minute and 50 per day |
| Ollama | Optional offline mode | Unlimited; runs on your own machine |

Free-tier limits change often; check each provider's console before relying on a number.

---

## 10. Implementation roadmap

Eight phases over 12 weeks, backend first. Each phase ends with a checkpoint you must pass before starting the next.

| Phase | Weeks | Focus | Requirements covered |
| --- | --- | --- | --- |
| 0 | 1 | Foundations and setup | Tooling, CI |
| 1 | 2 to 3 | Backend basics and auth | FR-1, FR-2, NFR-8 |
| 2 | 4 | Frontend basics | FR-1, FR-2 (UI) |
| 3 | 5 | Document ingestion | FR-3 to FR-8, NFR-5, NFR-10 |
| 4 | 6 to 7 | RAG chat | FR-9 to FR-14, NFR-2 to NFR-4, NFR-6 |
| 5 | 8 | Flashcards and quizzes | FR-15 to FR-18, NFR-1, NFR-7 |
| 6 | 9 to 10 | Learning loop and dashboard | FR-19 to FR-22 |
| 7 | 11 to 12 | Quality, deploy, portfolio | NFR-9, NFR-13, NFR-14 |

```mermaid
gantt
  title Study Buddy, 12-week plan
  dateFormat YYYY-MM-DD
  axisFormat W%W
  section Foundations
  Phase 0 Setup                 :p0, 2026-12-07, 7d
  section Backend
  Phase 1 Backend + auth        :p1, after p0, 14d
  section Frontend
  Phase 2 Frontend basics       :p2, after p1, 7d
  section AI core
  Phase 3 Ingestion             :p3, after p2, 7d
  Phase 4 RAG chat              :p4, after p3, 14d
  Phase 5 Cards + quizzes       :p5, after p4, 7d
  section Learning loop
  Phase 6 SM-2 + dashboard      :p6, after p5, 14d
  section Ship
  Phase 7 Quality + deploy      :p7, after p6, 14d
```

The Gantt chart assumes a start on Monday 2026-12-07; shift the first date to your real start.

---

## 11. Phase-by-phase plan

Eight phases over 12 weeks. Each phase lists what you build, what you learn, and a checkpoint you must pass before moving on. Backend comes before frontend on purpose: it is the bigger gap for a React Native developer, and the frontend then has a real API to talk to.

### Phase 0: Foundations and setup (week 1)

**Build**

- [ ] pnpm + Turborepo monorepo with `apps/web`, `apps/api`, `packages/db`, `packages/shared`
- [ ] Docker Compose file running Postgres (pgvector image) and Redis
- [ ] Strict TypeScript, ESLint and Prettier shared across packages
- [ ] GitHub repo with a CI workflow that runs `tsc --noEmit`

**You learn:** how HTTP works (methods, status codes, headers, JSON bodies), what a server process is, Docker images vs containers, environment variables, monorepo package linking.

**Checkpoint:** `docker compose up` starts both services; `pnpm dev` starts an empty Next.js page and a NestJS "hello" endpoint; you can call the endpoint with curl.

### Phase 1: Backend basics and auth (weeks 2 and 3)

**Build**

- [ ] Drizzle schema for `users` and `documents`; first migration (with `CREATE EXTENSION vector`)
- [ ] NestJS `UsersModule` and `AuthModule`: register, login, `/auth/me` (FR-1)
- [ ] Password hashing, JWT issue and verify, a guard protecting routes (FR-2)
- [ ] Request validation pipe; global error filter returning consistent JSON errors
- [ ] Unit tests for the auth service; one Supertest API test

**You learn:** NestJS modules, controllers, services and dependency injection; REST design; SQL tables, primary and foreign keys; migrations; password hashing; how JWTs are signed and verified; guards and pipes.

**Checkpoint:** you can register, log in and call a protected route from curl or Postman; the wrong token gets a 401; you can explain each NestJS decorator you used.

### Phase 2: Frontend basics (week 4)

**Build**

- [ ] Next.js App Router layout, Tailwind and shadcn/ui setup
- [ ] Register and login pages with React Hook Form + Zod
- [ ] Token storage (httpOnly cookie set by the API, or a Next.js route handler) and protected routes via middleware
- [ ] Empty dashboard and documents pages; TanStack Query for API calls

**You learn:** server vs client components, file-based routing and layouts, the browser's DOM and CSS box model, cookies vs localStorage and why it matters for security, CORS.

**Checkpoint:** log in through the browser, refresh the page and stay logged in; a logged-out user is redirected to login.

### Phase 3: Document ingestion (week 5)

**Build**

- [ ] Multipart upload endpoint with type and size checks (FR-3, NFR-10)
- [ ] BullMQ queue and worker: parse with `unpdf`, chunk, embed with Transformers.js, save (FR-4, FR-5)
- [ ] Empty-page detection (FR-6); topic grouping with the AI SDK and a Zod schema (FR-8)
- [ ] `LlmModule` with provider fallback (section 8.4)
- [ ] Upload UI with status polling; document list, rename, delete (FR-7)

**You learn:** file uploads on the web, background jobs and why APIs must respond fast, embeddings and what a vector is, the AI SDK's `generateText` with structured output.

**Checkpoint:** upload a 50-page PDF; status goes from processing to ready in under 2 minutes; chunks in the database have page numbers and embeddings; topics appear in the UI.

### Phase 4: RAG chat (weeks 6 and 7)

**Build**

- [ ] Vector search with Drizzle `cosineDistance` (week 6 starts here: get basic RAG working end to end)
- [ ] `/chat` endpoint with `streamText`; `useChat` in Next.js; citations rendered as clickable links (FR-9, FR-10, FR-12)
- [ ] "Not in your notes" gate (FR-11) and "Explain like I'm new" mode (FR-13)
- [ ] Citation check in `onFinish` (NFR-3)
- [ ] Week 7: keyword search, Reciprocal Rank Fusion, local reranker, query rewriting (FR-14)
- [ ] Evaluation script: 30 questions with known pages; report hit rate@5 before and after hybrid search and reranking (NFR-2)

**You learn:** how RAG works and fails, cosine similarity, full-text search, streaming responses over HTTP, prompt design for grounding, measuring AI quality with numbers instead of impressions.

**Checkpoint:** hit rate@5 is at least 80%; asking about something not in the notes gets a refusal; every citation opens the right source text.

### Phase 5: Flashcards and quizzes (week 8)

**Build**

- [ ] Shared Zod schemas for cards and questions in `packages/shared`
- [ ] Card generation job per topic with page validation (FR-15); card editing and reporting (FR-16)
- [ ] Quiz generation and instant grading with explanations (FR-17, FR-18)
- [ ] Flashcard flip UI and quiz UI

**You learn:** designing schemas for AI output, defensive validation, sharing types between client and server, building interactive UI on the web.

**Checkpoint:** 45 of 50 sampled questions are answerable from their cited page (NFR-1); malformed AI output never reaches the UI.

### Phase 6: Learning loop and dashboard (weeks 9 and 10)

**Build**

- [ ] SM-2 scheduler as a pure function with unit tests (FR-19)
- [ ] Review queue endpoint and daily review UI
- [ ] Topic mastery updates and weak-topic generation trigger (FR-20, FR-21)
- [ ] Dashboard: mastery per topic, due today, streak (FR-22)

**You learn:** turning an algorithm into tested code, SQL aggregation queries (GROUP BY, date filters), indexes and why a query is slow, simple data visualisation on the web.

**Checkpoint:** answer one topic wrong repeatedly for two simulated days and see its cards come back more often and new questions appear.

### Phase 7: Quality, deploy and portfolio (weeks 11 and 12)

**Build**

- [ ] Two-user security test: user B cannot read user A's data (NFR-9)
- [ ] Responsive pass at 375 px (NFR-13); loading and error states everywhere
- [ ] Deploy web, API, database and Redis on free tiers; production environment variables
- [ ] README: architecture diagram, demo GIF, evaluation numbers, "How it stays accurate" section

**You learn:** deployment, environment separation, logging in production, writing for reviewers and interviewers.

**Checkpoint:** a friend can sign up on the live URL, upload a PDF and complete a review session without your help.

---

## 12. Learning method

The project only teaches you what you type and debug yourself. If an AI assistant writes the code and you paste it, you finish with an app and almost no new skill. These rules protect the learning.

### 12.1 Rules for using AI while learning

1. **Read the official docs first** for every new tool (section 15), at least the "getting started" and core-concepts pages.
2. **Write the first version yourself**, even if it is slow and ugly. Use AI to review it, not to write it.
3. **Ask AI to explain, not to solve:** "why does this guard return 401?" teaches more than "fix my auth".
4. **Never commit code you cannot explain line by line.** If you used a snippet, rewrite it from memory the next day.
5. **Debug for 30 minutes before asking for help.** Read the full error, check the network tab, add logs.

### 12.2 Weekly routine (about 12 hours)

| Block | Time | What you do |
| --- | --- | --- |
| Learn | 3 h | Read docs and do the official tutorial for this phase's new tool |
| Build | 7 h | Work through the phase checklist; commit small and often |
| Reflect | 1 h | Write a short dev-log entry: what broke, why, how you fixed it |
| Review | 1 h | Re-read your own code from last week and refactor one thing |

### 12.3 Prove you learned it

At each checkpoint, without looking at your code, explain out loud or in your dev log:

- What happens, step by step, from a button click in the browser to a row in Postgres and back
- Why each new tool exists and what you would use if it did not
- One bug you hit and the real cause

The dev log becomes blog posts and interview stories later. "I measured hit rate@5 going from X% to Y% after adding a reranker" is a stronger interview answer than any feature list.

### 12.4 What carries over from React Native

- **Reuse:** TypeScript, React hooks and component thinking, TanStack Query, React Hook Form, Zod, Jest, debugging with logs and devtools.
- **Unlearn:** `View`/`Text` become HTML elements; Flexbox defaults differ (web defaults to `row`, React Native to `column`); there is no single app lifecycle, every page load is a fresh start.
- **New:** everything that runs on a server, where many users share one process and one database, and nothing a client sends can be trusted.

---

## 13. Risks and mitigations

The two biggest risks are wrong AI content and stalling in week 3 under too many new tools at once. Both have direct mitigations below.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Hallucinated cards or answers | Student learns a wrong fact | Generate only from retrieved chunks; page validation; citation check; "report card" button |
| Overwhelm from too many new tools | Project stalls in phases 1 to 3 | One new tool at a time; finish each checkpoint before the next phase; run jobs in-process at first if Redis slows you down, add BullMQ in phase 3 |
| Copy-pasting AI-written code | App ships, skills do not | Rules in section 12.1; rewrite-from-memory habit |
| Free-tier limits hit (HTTP 429) | Generation fails mid-way | Provider fallback; background jobs with retries; cache every generated item |
| A free model or tier disappears | Feature breaks overnight | Model names in environment variables; AI SDK makes switching providers a config change |
| Local models too heavy for a free host | API crashes on deploy | Use quantised model versions; measure memory locally first; fall back to a free embedding API for the deployed demo if needed |
| Scanned PDFs | No text extracted | Detect and tell the user (FR-6); OCR is out of scope for v1 |
| Poor chunking | Wrong or cut-off answers | Overlap; test with 3 real PDFs from different subjects; evaluation script |
| Security mistakes (leaked keys, cross-user data access) | Data exposure | `.env` never committed; ownership checks in every service; two-user API test |
| Scope creep | Never finished | Nothing marked "Could" before every "Must" requirement passes |

---

## 14. Glossary

Terms used in this document, explained from a React Native developer's point of view.

| Term | Meaning |
| --- | --- |
| REST API | A server exposing URLs (endpoints) that clients call with HTTP methods: GET reads, POST creates, PATCH updates, DELETE removes. Your RN apps called these; now you build them. |
| HTTP status code | Number in every response: 200 OK, 201 created, 400 bad input, 401 not logged in, 403 not allowed, 404 not found, 429 rate limited, 500 server error. |
| Middleware | Code that runs before a request reaches its handler, for example checking the token. |
| Controller / Service (NestJS) | Controller receives the HTTP request and returns a response; service holds the business logic. Like a screen component versus a custom hook. |
| Module (NestJS) | A folder-level unit grouping related controllers and services, such as `AuthModule`. |
| Dependency injection | NestJS creates services and hands them to classes that ask for them in their constructor, instead of you calling `new`. Similar idea to React Context providing a value. |
| Guard / Pipe (NestJS) | Guard decides whether a request may proceed (auth); pipe transforms or validates input. |
| JWT | Signed token proving who the user is. The server signs it at login and verifies the signature on every request. |
| CORS | Browser rule blocking a page from calling an API on another domain unless the API allows it. Does not exist in React Native, so it surprises most RN developers. |
| httpOnly cookie | Cookie JavaScript cannot read, which protects the token from injected scripts. The web's closest thing to SecureStore. |
| Server component / client component (Next.js) | Server components render on the server and send HTML; client components (`'use client'`) run in the browser and can use state and effects. All RN components are effectively client components. |
| SSR | Server-side rendering: HTML built on the server per request, so the first paint is fast and crawlable. |
| Migration | A versioned file that changes the database schema, applied in order, so every environment has the same tables. |
| ORM | Library that maps database tables to typed code. Drizzle is the ORM here. |
| Index (database) | Lookup structure that makes queries on a column fast, at the cost of slower writes. |
| Job queue / worker | The API puts slow work (PDF processing) on a queue and returns at once; a separate worker process picks it up. |
| Embedding | A list of numbers (here 384) representing the meaning of a text. Similar meanings give nearby vectors. |
| Vector search | Finding chunks whose embeddings are closest to the question's embedding, measured by cosine similarity. |
| Chunk | A piece of a document (about 500 tokens) small enough to search and to fit in a prompt. |
| Token | The unit LLMs read and count; roughly three quarters of an English word. |
| RAG | Retrieval-augmented generation: search your documents first, then let the LLM answer using only what was found. |
| Reranker | A slower, more accurate model that re-scores the top search results against the question. |
| Structured output | Asking the LLM for JSON matching a schema, then validating it, instead of parsing free text. |
| Streaming | Sending a response piece by piece as it is generated, so text appears word by word. |
| Rate limit (429) | Provider refusing requests because you sent too many in a time window. |
| SM-2 | Spaced repetition algorithm (from SuperMemo) that schedules each card further apart the better you remember it. |
| Monorepo | One repository holding several apps and shared packages. |
| CI | Continuous integration: automated checks (types, tests) on every push. |

---

## 15. Sources (official docs to learn from)

Read these in the phase where each tool first appears.

| Tool | Docs | Phase |
| --- | --- | --- |
| Turborepo | https://turborepo.com/docs | 0 |
| pnpm workspaces | https://pnpm.io/workspaces | 0 |
| Docker Compose | https://docs.docker.com/compose/ | 0 |
| NestJS | https://docs.nestjs.com | 1 |
| Drizzle ORM | https://orm.drizzle.team/docs/overview | 1 |
| PostgreSQL tutorial | https://www.postgresql.org/docs/current/tutorial.html | 1 |
| Next.js (App Router) | https://nextjs.org/docs | 2 |
| Tailwind CSS | https://tailwindcss.com/docs | 2 |
| shadcn/ui | https://ui.shadcn.com/docs | 2 |
| TanStack Query | https://tanstack.com/query/latest/docs | 2 |
| MDN Web Docs (HTTP, CORS, cookies) | https://developer.mozilla.org/en-US/docs/Web/HTTP | 0 to 2 |
| BullMQ | https://docs.bullmq.io | 3 |
| unpdf | https://github.com/unjs/unpdf | 3 |
| Transformers.js | https://huggingface.co/docs/transformers.js | 3 |
| pgvector | https://github.com/pgvector/pgvector | 3 to 4 |
| Vercel AI SDK | https://ai-sdk.dev/docs | 3 to 5 |
| Gemini API (free tier, rate limits) | https://ai.google.dev/gemini-api/docs/rate-limits | 3 |
| Groq | https://console.groq.com/docs | 3 |
| OpenRouter | https://openrouter.ai/docs | 3 |
| Zod | https://zod.dev | 5 |
| SM-2 algorithm (SuperMemo) | https://super-memory.com/english/ol/sm2.htm | 6 |

Free-tier figures in this document were taken from provider documentation and 2026 comparison articles as of December 2026. Recheck them before you build.
