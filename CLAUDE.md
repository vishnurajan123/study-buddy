# Study Buddy

Learning project: a student's own notes and PDFs become cited answers, flashcards, quizzes and spaced review. The user is a React Native developer learning web frontend, backend, databases and applied AI. Explain new concepts briefly (with an RN comparison where one exists) and keep work at course scope, not production scope.

## Project docs

- `Study-Buddy-SRS-and-Implementation-Plan.md` - requirements (FR-n, NFR-n IDs), tech stack, and the 8-phase plan. Work through the phases in order.
- `docs/project-files.md` - what every file is for, written for a beginner. Update it when adding, moving or removing files.
- `README.md` - setup, first run, commands table.

## Status (2026-12-09)

Phase 0 (setup) done: workspace, client and server skeletons, `GET /api/health` end to end, axios + TanStack Query in the client, CI workflow file. Not done yet:

- pgvector is not installed in the local Postgres (needed for the Phase 1 migration; the user installs it, it writes to Program Files).
- `server/.env` `DATABASE_URL` still has the `<user>:<password>` placeholder; the user fills it in. Never write or ask for the password in chat.
- git is initialised but nothing is committed and there is no remote. Commit or push only when asked.

Next: Phase 1 (Drizzle `users` + `documents` tables, auth).

## Structure

Bun workspace with the same layout as `D:\learning\helpdesk`: one `bun.lock`, one hoisted `node_modules` at the root (`bunfig.toml`: `linker = "hoisted"`). No Turborepo.

```
client/   Next.js 16.5 App Router, React 19, Tailwind v4, axios, TanStack Query v5    :3000
server/   NestJS 12 (ESM) run directly by Bun, no build step; Drizzle + pg; Vitest    :3001/api
core/     Zod schemas shared by client and server; TypeScript source, no build step
docker-compose.yml   Redis only (Postgres is installed locally)
```

Deviations from the SRS: Bun instead of pnpm + Turborepo; local Postgres instead of Docker; oxlint instead of ESLint.

### core

- `core/src/index.ts` is the public API. Import with `from 'core'`, never from files inside it. client and server depend on it with `"core": "workspace:*"`.
- `core/src/health.ts` - `healthResponseSchema` / `HealthResponse` (body of `GET /api/health`).
- Put every request and response schema here, one file per area. Keep `core` free of React, NestJS, Drizzle and DOM/Node APIs.

### server

- `src/main.ts` - creates the app, `setGlobalPrefix('api')`, CORS for `WEB_ORIGIN`, listens on `PORT` (3001).
- `src/app.module.ts` - root module; `ConfigModule.forRoot({ isGlobal: true })` loads `server/.env`.
- `src/app.controller.ts` / `app.service.ts` - `GET /api` (hello) and `GET /api/health`. Samples; feature code goes in its own module (`bunx nest g module <name>`).
- `src/db/schema.ts` - Drizzle tables (empty until Phase 1). `src/db/ping.ts` - `bun run db:ping` connection check.
- `drizzle.config.ts` - schema path; migrations go to `server/drizzle/` (created by the first `bun run db:generate`, commit it).
- Read `server/AGENTS.md` for NestJS 12 specifics (newer than training data; first-party packages to prefer).

### client (`client/src`)

```
app/                    route files only (page.tsx, layout.tsx, loading.tsx, ...)
components/<page>/      UI, one folder per page (home/ for app/page.tsx)
components/providers/   app-wide wrappers (QueryProvider, used in app/layout.tsx)
services/               every API call; api.ts = shared axios instance `api`, API_URL, getErrorMessage()
hooks/queries/          useQuery hooks (reads), one per file, e.g. use-health.ts
hooks/mutations/        useMutation hooks (writes), one per file (empty until Phase 2)
lib/                    setup that is not UI or API, e.g. query-client.ts (getQueryClient)
```

- Read `client/AGENTS.md`: this Next.js is newer than training data; check `node_modules/next/dist/docs/` before writing Next code. Notable: `middleware.ts` is now `proxy.ts`; `cacheComponents` is on, so uncached server fetches need `<Suspense>`.
- `next.config.ts` has `transpilePackages: ['core']`.

## Conventions

- Data flow in Client Components: component -> hook (`hooks/queries` or `hooks/mutations`) -> service (`services/<area>.ts`) -> `api` (axios) -> NestJS. Never keep API results in `useState`. Server Components may call services directly.
- Services are plain async functions that **throw** on failure and validate responses with the `core` schema (`schema.parse(data)`). Show errors with `getErrorMessage(err)`.
- Components hold no fetch code and no API constants. Hooks only in Client Components (`'use client'`).
- `getQueryClient()` returns a new client per request on the server and one shared client in the browser. Defaults: `staleTime` 1 minute; retry network/5xx errors twice, never 4xx.
- Import with `@/...` inside client. Relative imports in server and core end in `.ts`.
- File names: kebab-case (`api-status.tsx`, `use-health.ts`).
- Env: `server/.env` (DATABASE_URL, REDIS_URL, PORT, WEB_ORIGIN) and `client/.env` (NEXT_PUBLIC_API_URL), each copied from the `.env.example` beside it. Never put a secret in a `NEXT_PUBLIC_` variable.
- TypeScript `~7.0.2` in every package; keep them on one version. Lint with oxlint in both apps (typescript-eslint does not support TS 7.0).
- Postgres: local Windows service `postgresql-x64-19`, port 5432. Do not add Postgres to `docker-compose.yml`.

## Commands

Use Bun, not npm. `bun install` at the root; run everything else inside the package folder.

| Where | Command | What it does |
| --- | --- | --- |
| server | `bun run dev` | API on :3001, restarts on save |
| server | `bun run typecheck` / `lint` | tsc / oxlint |
| server | `bun run test` / `test:e2e` | Vitest unit (`src/**/*.spec.ts`) / e2e (`test/**/*.e2e-spec.ts`) |
| server | `bun run db:ping` | Check the Postgres connection |
| server | `bun run db:generate` / `db:migrate` / `db:studio` | Drizzle migrations and browser |
| server | `bunx nest g module <name>` | Generate a NestJS module/controller/service |
| client | `bun run dev` | Next.js on :3000 |
| client | `bun run typecheck` / `lint` / `build` | `next typegen` + tsc / oxlint / production build |
| core | `bun run typecheck` | Type-check the shared package |
| root | `docker compose up -d` | Start Redis |
| any package | `bun add <pkg>` / `bun add -d <pkg>` | Add a dependency to that package |

Before calling a change done, run typecheck and lint in every package you touched, `bun run test` in server, and `bun run build` in client for client changes. Stop any dev servers you started.
