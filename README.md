# Study Buddy

Turns your lecture PDFs and notes into cited answers, flashcards and quizzes. Spec and 12-week plan: [Study-Buddy-SRS-and-Implementation-Plan.md](Study-Buddy-SRS-and-Implementation-Plan.md).

## Structure

A Bun workspace with the same layout as helpdesk: one `bun.lock` and one hoisted `node_modules` at the root (`bunfig.toml` sets `linker = "hoisted"`).

```
client/   Next.js 16 (App Router) + Tailwind v4             http://localhost:3000
server/   NestJS 12, run directly by Bun; Drizzle + pg        http://localhost:3001/api
core/     Zod schemas shared by client and server; TypeScript source, no build step
docker-compose.yml   Redis only (Postgres runs natively on this machine)
```

Deviations from the SRS (section 9.4): Bun workspace instead of pnpm + Turborepo; Postgres installed locally, not in Docker; oxlint instead of ESLint (typescript-eslint does not support TypeScript 7.0 yet).

Every package uses TypeScript `~7.0.2` (same as helpdesk). File-by-file guide: [docs/project-files.md](docs/project-files.md).

## First run

Prerequisites: Bun, Docker, a local PostgreSQL server.

```bash
bun install                                   # at the repo root
cp server/.env.example server/.env            # put your Postgres user/password in DATABASE_URL
cp client/.env.example client/.env
"/c/Program Files/PostgreSQL/19/bin/createdb" -U postgres studybuddy   # or create it in pgAdmin
docker compose up -d                          # Redis
```

Then, in two terminals:

```bash
cd server && bun run dev      # API on :3001, restarts on save
cd client && bun run dev      # web on :3000
```

Check it works:

```bash
curl http://localhost:3001/api          # Hello from Study Buddy API
curl http://localhost:3001/api/health   # {"status":"ok","service":"api","time":"..."}
cd server && bun run db:ping            # prints the Postgres version if server/.env is right
```

Open http://localhost:3000: the page shows the API status it fetched.

## Commands

Run `bun install` at the root; run everything else inside the package folder.

| Where | Command | What it does |
| --- | --- | --- |
| server | `bun run dev` | NestJS on :3001, restarts on save |
| server | `bun run typecheck` / `lint` / `test` | tsc, oxlint, Vitest |
| server | `bun run db:ping` | Check the Postgres connection |
| server | `bun run db:generate` / `db:migrate` | Drizzle migrations (from Phase 1) |
| server | `bunx nest g module <name>` | Generate a NestJS module/controller/service |
| client | `bun run dev` | Next.js on :3000 |
| client | `bun run typecheck` / `lint` / `build` | tsc, oxlint (Next.js + React + a11y rules), production build |
| core | `bun run typecheck` | Type-check the shared package |
| any package | `bun add <pkg>` / `bun add -d <pkg>` | Add a dependency to that package |
