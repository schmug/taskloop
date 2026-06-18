# TaskLoop — repo conventions

100%-Cloudflare task-management proof of concept. A user creates a task; a Workers AI
agent decomposes/tags/estimates it into ≤2-block subtasks; a deterministic scheduler
auto-blocks a mock single-day calendar (45-min focus + 15-min break, 8 slots/day).

## Architecture
- **Single Cloudflare Worker (Hono)** serves a React SPA via Workers Assets and exposes `/api/*`.
- **Cloudflare Access** authenticates each request; the email resolves to a per-person
  **Durable Object** (`TaskAgentDO`) holding that person's tasks/subtasks/blocks/day-config
  in native `ctx.storage.sql` (DO-SQLite).
- A thin **D1** database maps `email → DO id` (JIT-provisioned).
- The DO runs the **agent loop** (Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast`,
  structured JSON + retry) and a **deterministic scheduler**. The LLM decides *what* and
  *how big*; plain TypeScript decides *where in the day*.

## Layout
- `shared/` — isomorphic, dependency-light (no Workers/DOM globals): `ApiResult`, ids, time, constants, Zod schemas.
- `workers/` — Worker + DO + agent + scheduler + routes.
- `app/` — React SPA (single day-view screen).
- `tests/` — Vitest: `shared`/`worker` (workers pool) and `app` (jsdom).

## Conventions
- **TDD**: failing test first → implement → confirm tests + typecheck. Report counts explicitly.
- **Zod** for all validation; types are `z.infer<...>`.
- **`ApiResult<T>`** envelope on every route; typed error with a `code`.
- **UUIDv7** IDs; **epoch-seconds** timestamps (convert at the boundary).
- Native `ctx.storage.sql` (no ORM). DO tables created idempotently in `blockConcurrencyWhile`.
- Access JWT verified with `jose` (`createRemoteJWKSet` + `jwtVerify`); dev bypass via env-gated header.
- Conventional-commit prefixes. Branch + PR; never push to main.

## Commands
- `npm test` — full Vitest suite (live Workers AI test is opt-in; skipped unless `RUN_AI_TESTS=true`).
- `npm run typecheck` — `tsc --noEmit`.
- `npm run dev` — Vite + Cloudflare plugin dev server.
- `npm run db:local` — apply the D1 `users` migration to the local dev database (run once before first `dev`).

## Local dev / smoke setup
- The Vitest worker pool applies `migrations/d1` automatically (via `readD1Migrations` +
  `applyD1Migrations` in `tests/worker/apply-migrations.ts`), so tests need no manual DB setup.
- For a live dev server, apply the migration once: `npm run db:local`, then `npm run dev`.
  Auth uses the env-gated dev bypass: send `X-Dev-Email: you@example.com` on `/api/*` requests
  (enabled by `ALLOW_LOCAL_DEV_AUTH=true` in `wrangler.jsonc`).
- The static-assets (`ASSETS`) binding + SPA serving come from `@cloudflare/vite-plugin` at
  dev/build time; it is intentionally not in `wrangler.jsonc` so the Vitest pool needs no built
  `dist/client`. `npm run build` emits the deploy-ready worker + assets under `dist/`.

## Test harness notes
- `vitest.config.ts` composes two projects from separate files: `vitest.workers.config.ts`
  (`defineWorkersProject`, runs in workerd) and `vitest.app.config.ts` (jsdom). Wrapping only the
  top-level config does NOT propagate the workers pool into nested projects.
- The worker project runs with `isolatedStorage: false` + `singleWorker: true`: per-test isolated
  storage cannot pop DO-SQLite's `.sqlite-shm` WAL file, and a single runtime keeps the shared
  D1 `d1_migrations` table from racing. Tests stay independent by using a unique DO name per case.

## Scope (v0)
Build ONLY the core loop (structured intake → clarify-if-ambiguous → decompose → tag →
estimate → auto-block) + the human edit path. OUT: feedback pills, `blocked_by` resolution,
pub/sub, learning loop, loomwiki, Google Calendar, meeting/inbox intake. `blocked_by` is a stub column.
