# TaskLoop MVP — Design

> **Status:** Approved design, pre-implementation.
> **Owner:** Cory
> **Date:** 2026-06-17
> **Source spec:** [`TASKLOOP-MVP-SPEC.md`](../../../TASKLOOP-MVP-SPEC.md)
> **Reference implementations:** loomwiki (`/Users/cory/loomwiki`), PhishSOC (`/Users/cory/PhishSOC`)

This document refines the MVP spec into a build-ready design. It resolves the
open decisions, fixes the architecture against two existing Cloudflare-native
projects, and defines the data model, agent loop, scheduler, and API surface.

---

## 1. Goal & acceptance criteria

Prove the core loop on Cloudflare with no external calendar:

> **A user creates a task → the agent decomposes it → the agent blocks the calendar.**

Everything is Cloudflare-native: Workers, Durable Objects, Workers AI, Cloudflare
Access. No Google Calendar, no per-token external LLM API.

The loop, in full:

```
Human captures a work unit (structured intake)
        │
        ▼
Agent reviews → asks clarifying questions ONLY if genuinely ambiguous
        │
        ▼
Agent decomposes into atomic subtasks (if > 2 blocks) → tags → estimates blocks
        │
        ▼
Deterministic scheduler places 45-min focus blocks into free slots
        │
        ▼
Human executes during the block, or edits the calendar (trusted ground truth)
```

**Core design principle:** the **LLM decides _what_ and _how big_** (decomposition,
tagging, block-count estimate). **Deterministic code decides _where in the day_**
(slot placement). This eliminates minute-level time hallucination and keeps the
scheduler predictable and testable.

---

## 2. Decisions locked

From the design conversation (spec §9 open decisions):

| # | Decision | Choice |
|---|----------|--------|
| Scope | MVP breadth | **Tight core loop**: intake → clarify-if-ambiguous → decompose → tag → estimate → block. Feedback pills and dependencies deferred to fast-follow. |
| State | Where state lives | **Per-person Durable Object** with DO-SQLite as system-of-record (PhishSOC `MailboxDO` pattern). Thin D1 maps user → DO. |
| Q1 | Workers AI model | **`@cf/meta/llama-3.3-70b-instruct-fp8-fast`** (both reference projects run this today). |
| Q3/Q4 | Confidence & cold-start | **Auto-block from day one + visible confidence indicator + one-line "what I decided / why"**. Human corrects via edits, not pre-approval. |

Lower-stakes decisions taken at spec defaults (reopen any on request):

| # | Decision | Default taken |
|---|----------|---------------|
| Q0 | Project name | Keep **TaskLoop** (working name). |
| Q2 | Users in PoC | Single-person core first; `blocked_by` column stubbed, not wired. |
| Q5 | Decomposition threshold | Force a split above **> 2 blocks**. |
| Q6 | Feedback pill set | N/A in v0 (capture deferred). Pill list preserved in spec §4 for Phase 2. |
| Q7 | Prioritization | **Due-date, then FIFO.** Deliberately dumb. |
| Q8 | Intake schema | Proposed schema: outcome/title, estimated blocks (optional — agent may estimate), `blocked_by` (stub), hard constraints, priority/due date. |
| Q9 | Blocker clearing | Manual — but dependencies are out of v0 entirely, so no mechanism ships. |
| Q10 | Auth | **Cloudflare Access (Zero Trust)** JWT. |
| Q11 | Calendar view | **Single-day view** for v0; week view is the fast-follow. |

---

## 3. Architecture (100% Cloudflare)

```
Browser  — React Router v7 (SSR) + Vite + Tailwind v4
   │  fetch /api/*   (ApiResult<T> envelope, TanStack Query)
   ▼
Cloudflare Worker  — Hono
   │  Cloudflare Access JWT verified in middleware (fail-closed in prod)
   │  resolve email → userId → DO stub
   │  RPC: env.TASK_AGENT.get(idFromName(userId))
   ▼
TaskAgentDO  (one Durable Object per person)
   │  DO-SQLite system-of-record (Drizzle over durable-sqlite)
   │  tables: tasks · subtasks · blocks · day_config
   │
   ├─ planTask()  ──►  Workers AI  @cf/meta/llama-3.3-70b-instruct-fp8-fast
   │                    structured JSON out, Zod-validated, retry ≤ 2×
   │
   └─ schedule()  ──►  deterministic TS scheduler
                        places 45-min focus blocks into free slots

Thin D1 (global):  users(email → do_id, display_name, created_at)
```

**Why per-person DO:** it *is* the single-player isolation boundary from spec §5
(John's agent cannot introspect Susan's). It is the natural home for the Phase-2
pub/sub blocker-clearing broker, so multiplayer needs no data-layer rewrite. It
mirrors PhishSOC's proven `MailboxDO` pattern (one DO per mailbox).

**Frontend choice:** React Router v7 SSR + Vite + Tailwind v4 (PhishSOC's stack)
over loomwiki's Astro, because TaskLoop is an interactive SPA, not a content site.

**Single deployable** (Worker + SPA in one project, PhishSOC-style), not a
monorepo — keeps PoC friction low. loomwiki's pnpm-monorepo split is unnecessary
for one app.

---

## 4. Data model

DO-SQLite, per person. Drizzle schema (`workers/db/schema.ts`). Times are unix
epoch **seconds** (integer); convert at the route boundary. IDs are UUIDv7.

### `tasks`
| column | type | notes |
|--------|------|-------|
| `id` | text PK | UUIDv7 |
| `title` | text | outcome / what "done" looks like |
| `status` | text | `captured` → `planned` → `scheduled` → `done` |
| `estimated_blocks` | integer | nullable on intake; agent fills it |
| `priority` | text | `low` \| `normal` \| `high` |
| `due_date` | integer | epoch sec, nullable |
| `hard_constraint` | text | nullable — e.g. "must finish by Fri", fixed time |
| `blocked_by` | text | **stubbed, unused in v0** (Phase 2 dependency seam) |
| `overall_confidence` | real | 0–1, set by `planTask` |
| `rationale` | text | one-line "what I decided / why" |
| `created_at` | integer | epoch sec |

### `subtasks`
| column | type | notes |
|--------|------|-------|
| `id` | text PK | UUIDv7 |
| `task_id` | text FK → tasks.id | |
| `title` | text | |
| `estimated_blocks` | integer | **≤ 2** (decomposition invariant) |
| `tags` | text | JSON array |
| `order` | integer | sequence within task |
| `confidence` | real | 0–1 |
| `created_at` | integer | epoch sec |

### `blocks`
| column | type | notes |
|--------|------|-------|
| `id` | text PK | UUIDv7 |
| `subtask_id` | text FK → subtasks.id | nullable for pure human events |
| `day` | text | `YYYY-MM-DD` (person's local day) |
| `slot_index` | integer | 0–7 |
| `kind` | text | `focus` (v0 only; `break` is implicit, not stored) |
| `origin` | text | `agent` \| `human` — distinguishes agent blocks from human edits |
| `title` | text | denormalized for fast render |
| `created_at` | integer | epoch sec |

`origin` is the seam for Phase-2 feedback-pill capture: a human edit flips/creates
`origin='human'`, and the pill + diff can be layered on without migration.

### `day_config`
| column | type | default |
|--------|------|---------|
| `start_time` | text | `09:00` |
| `focus_min` | integer | 45 |
| `break_min` | integer | 15 |
| `slots` | integer | 8 |

Single row per person.

---

## 5. The agent loop (`planTask`)

A DO RPC method. **One** Workers AI call per round, returning a discriminated union:

```ts
// Zod-validated response contract
type PlanResult =
  | { needs_clarification: true; questions: string[] }   // only if genuinely ambiguous
  | {
      needs_clarification: false;
      subtasks: Array<{
        title: string;
        estimated_blocks: 1 | 2;     // hard cap — anything bigger MUST be split
        tags: string[];
        confidence: number;          // 0–1
      }>;
      overall_confidence: number;    // 0–1
      rationale: string;             // one line, surfaced on the block
    };
```

Flow:
1. `planTask(taskInput)` builds a system prompt + the structured task input and
   calls Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`).
2. Response is parsed with Zod; on parse failure, retry up to **2×** with a
   "return valid JSON only" reminder (PhishSOC `workers/agent` pattern).
3. If `needs_clarification`, persist nothing, return questions to the UI. The
   human answers with short constrained input; `planTask` re-runs with answers
   appended. (No freeform NL normalization — answers are bounded.)
4. Otherwise persist `subtasks`, store `overall_confidence` + `rationale`, then
   **immediately invoke the scheduler** (§6) and set `tasks.status = 'scheduled'`.
   This is the auto-block behavior (Q4): a confident plan lands on the calendar in
   the same request, no human pre-approval. The response returns the placed blocks
   plus the confidence indicator and rationale for the UI to surface. `status` is
   only `planned` (not yet `scheduled`) if the scheduler found no free slots today
   and the work fell to the backlog.

**Decomposition invariant:** the prompt instructs the model that any unit it
would estimate above **2 blocks must be split** into multiple ≤2-block subtasks.
Enforced again in code: if any returned `estimated_blocks > 2`, reject and retry.

**Statelessness:** `planTask` is a pure function of `(taskInput, answers)`. The DO
provides persistence and (later) the day's free slots, but reasoning carries no
hidden agent memory — this is what keeps loomwiki / transcript / inbox intake
pluggable later without rearchitecting (spec §8).

---

## 6. The scheduler (deterministic, no LLM)

A plain-TS function `schedule(day)` invoked after planning. No model call.

- The day has **8 focus slots** on a 60-min cadence (45 focus + 15 break),
  starting at `day_config.start_time` (default 09:00). Slot `i` focus window =
  `start + i*60min` for 45 min.
- Gather unscheduled subtasks; order by **`due_date` asc, then `created_at` asc**
  (FIFO) — spec Q7, kept dumb.
- For each subtask, find the next **free consecutive** slots equal to its
  `estimated_blocks` (1 or 2). "Free" = a slot with no `origin='human'` event and
  no already-placed agent block.
- Write one `blocks` row per slot with `origin='agent'`.
- The agent **only creates** blocks. It never moves, resizes, or deletes —
  including human-created events (spec §3).
- Subtasks that don't fit today remain unscheduled and appear in a **backlog**
  list beside the calendar. Single-day scope for v0; multi-day spillover is the
  week-view fast-follow.

Because placement is deterministic, it is unit-testable without the model and
cannot hallucinate times.

---

## 7. Permissions model (spec §3)

- **Agent:** `create` + `read` blocks. **Cannot edit or delete.**
- **Human:** full control — move, resize, cancel, reflow.
- **Human input is trusted ground truth.** A human edit is a correction signal,
  never something the agent undoes.

v0 records the human edit (`origin='human'`) but does **not** yet capture the
structured "why" pill — that is the first fast-follow, and the `origin` column
plus an event diff make it additive.

---

## 8. API surface (Hono, `ApiResult<T>` envelope)

All authenticated via Cloudflare Access. `ApiResult<T> = { ok: true; data: T } |
{ ok: false; error: { code, message } }` (loomwiki `packages/shared/src/result.ts`).

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/me` | current user + day_config |
| GET | `/api/day?date=YYYY-MM-DD` | day_config + blocks + backlog for the day |
| POST | `/api/tasks` | intake; runs `planTask`; **auto-schedules on a confident plan**; returns placed blocks + confidence, or clarifying questions |
| POST | `/api/tasks/:id/answers` | submit clarification answers; re-runs `planTask` (then auto-schedules) |
| POST | `/api/schedule/reflow` | re-run `schedule()` over the backlog (e.g. after a human frees a slot) — backlog placement only, never touches existing blocks |
| GET | `/api/tasks` | backlog (unscheduled tasks/subtasks) |
| POST | `/api/blocks` | human creates a block (`origin='human'`) |
| PATCH | `/api/blocks/:id` | human moves/resizes a block (`origin='human'`) |
| DELETE | `/api/blocks/:id` | human cancels a block |

Note the asymmetry: there is **no** agent-facing edit/delete path — those verbs
are reachable only by the human routes.

---

## 9. Auth

Cloudflare Access (Zero Trust) JWT, free for ≤50 users — matches "a handful of
coworkers." Middleware verifies `Cf-Access-Jwt-Assertion` against the team JWKS,
extracts the authenticated email, and resolves it to a DO (JIT-provision the
`users` row + DO on first request). Fail-closed in production if Access vars are
absent; dev bypass via an explicit env-gated header (both reference projects do
this — loomwiki `apps/worker/src/middleware/auth.ts`, PhishSOC `workers/app.ts`).

---

## 10. Project layout & conventions

Single deployable, PhishSOC-style:

```
taskloop/
├── CLAUDE.md                 # maintained as we build
├── wrangler.jsonc            # Worker + DO binding + D1 + AI binding + migrations
├── vite.config.ts            # Vite + Cloudflare plugin + Tailwind v4
├── workers/
│   ├── app.ts                # Hono app + Access auth + SPA fallback
│   ├── types.ts              # Env interface (all bindings)
│   ├── do/TaskAgentDO.ts     # per-person DO: state + planTask + schedule
│   ├── db/schema.ts          # Drizzle DO-SQLite schema
│   ├── db/migrations.ts      # manual DO migration runner (PhishSOC pattern)
│   ├── agent/plan.ts         # Workers AI call + Zod contract + retry
│   ├── scheduler/place.ts    # deterministic slot placement
│   └── routes/               # Hono sub-apps (tasks, day, blocks)
├── shared/                   # Zod schemas + ApiResult + constants
├── app/                      # React Router v7 SPA (intake form, day calendar, backlog)
└── tests/                    # Vitest: pure fns, DO integration, frontend
```

Conventions inherited from both projects (and your global CLAUDE.md):
- **TDD** — failing test first, then implementation, then confirm build +
  typecheck + tests before any PR. Report results explicitly.
- **Zod** for all validation; types are `z.infer<...>`.
- **`ApiResult<T>`** envelope on every route; typed error with a `code`.
- **UUIDv7** IDs; **epoch-seconds** timestamps (convert at boundary).
- **Vitest** with node + DO-integration + jsdom projects.
- DO-SQLite migrations are forward-only, one tag per DO class.
- Open a PR; never push to main. Conventional-commit prefixes.

---

## 11. Time model (locked, spec §6)

8-hour day · 45-min focus blocks + 15-min breaks (~8 blocks/day) · tasks estimated
in **blocks, not minutes** · multi-block subtasks get consecutive blocks · anything
> 2 blocks **must** be decomposed rather than scheduled as a long session.

---

## 12. Explicitly out of scope (Phase 2+)

Seams left where cheap (noted above):
- Structured feedback pills + edit-diff capture → first fast-follow (`origin` seam).
- `blocked_by` dependency resolution + manual blocker clearing (`blocked_by` column stub).
- Pub/sub event bus for automatic blocker clearing (DO is the future broker home).
- The learning/calibration loop that consumes feedback to refine estimates.
- loomwiki integration (TaskLoop as an interface on the knowledge layer; loomwiki
  exposes `/api/search`, `/api/wiki-tree`, `/api/proposals` to pull task context).
- Real Google Calendar integration.
- Meeting recording / diarization → task extraction; inbox/Slack signal routing.
- Any cross-agent coordination.

---

## 13. Build order (TDD; stop after step 4)

1. **Intake → state** — task record lands in DO-SQLite; D1 user mapping; validated
   intake schema. Prove the questions are useful.
2. **Agent loop** — `planTask` Workers AI call: clarify-if-ambiguous → decompose
   → tag → estimate, Zod-validated with retry. Enforce the ≤2-block invariant.
3. **Scheduler + calendar render** — deterministic placement; agent writes focus
   blocks (create/read only); single-day calendar UI with confidence + rationale
   surfaced on each block.
4. **Human edit path** — create/move/resize/cancel writes `origin='human'`; agent
   reads but never overrides.

Do **not** start the learning loop, pub/sub, dependencies, or any Phase-2 item
until the core loop is proven with real coworkers.

---

## 14. Carried risks (track, don't solve now)

- **Cold start** — early estimates/decomposition are rough; one bad block can
  break trust before the agent has data. Confidence surfacing + cheap human
  edits are the mitigation.
- **Adoption friction** — structured intake + trusting agent calendar-blocking is
  real behavior change; the UI must earn trust fast.
- **Decomposition quality** on the 70b model — revisit model choice (Q1) if weak.
- **Broken dependencies** — out of v0, but ownership of reschedule/notify when an
  upstream slips is undefined; keep visible for Phase 2.
