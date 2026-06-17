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

## Scope (v0)
Build ONLY the core loop (structured intake → clarify-if-ambiguous → decompose → tag →
estimate → auto-block) + the human edit path. OUT: feedback pills, `blocked_by` resolution,
pub/sub, learning loop, loomwiki, Google Calendar, meeting/inbox intake. `blocked_by` is a stub column.
