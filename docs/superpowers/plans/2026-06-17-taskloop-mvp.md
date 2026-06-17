# TaskLoop MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the TaskLoop core loop on Cloudflare — a user creates a task, the agent decomposes/tags/estimates it, and the agent auto-blocks a mock calendar — with no external calendar.

**Architecture:** A single Cloudflare Worker (Hono) serves a React SPA via Workers Assets and exposes `/api/*`. Cloudflare Access authenticates each request; the user's email resolves to a per-person Durable Object (`TaskAgentDO`) that holds all of that person's tasks, subtasks, blocks, and day config in DO-SQLite (native `ctx.storage.sql`). The DO runs the agent loop (Workers AI, `llama-3.3-70b-instruct-fp8-fast`, structured JSON + retry) and a deterministic scheduler that places 45-minute focus blocks. The LLM decides *what* and *how big*; plain TypeScript decides *where in the day*.

**Tech Stack:** Cloudflare Workers · Durable Objects (native `ctx.storage.sql`) · Workers AI · D1 (user directory) · Hono · Zod · `jose` (Access JWT) · `uuidv7` · Vite + React (SPA, single screen) · Tailwind v4 · Vitest (`@cloudflare/vitest-pool-workers` + jsdom).

**Source design:** [`docs/superpowers/specs/2026-06-17-taskloop-mvp-design.md`](../specs/2026-06-17-taskloop-mvp-design.md)

---

## Plan-level decisions & deviations (read before starting)

1. **Plain Vite + React SPA, not React Router SSR.** The design doc named "React Router v7 (SSR)". This plan uses a plain Vite + React **SPA** served as static assets by the Worker with an index.html fallback. v0 has a single screen (the day view), so a router is unnecessary — add React Router when the week view lands (Q11 fast-follow). Rationale: SSR + routing earn little for a one-screen authenticated PoC and add config risk; "bias to the simplest thing that proves the loop" (spec §7). This is the one intentional deviation from the design — flagged here, not silent.
2. **Native config via skills.** For exact `wrangler.jsonc` binding syntax, the DO SQLite test harness, and Workers AI request/response shapes, consult the **`cloudflare`**, **`durable-objects`**, and **`workers-best-practices`** skills during execution rather than trusting memory. This plan gives correct architecture and full application code; confirm platform boilerplate against current docs.
3. **JWT via `jose`.** Per global guardrails, Access JWT verification uses `jose`'s `createRemoteJWKSet` + `jwtVerify` — never hand-rolled crypto.
4. **Table creation** is idempotent `CREATE TABLE IF NOT EXISTS` run once per DO instance inside `blockConcurrencyWhile`. No migration-runner framework for the PoC; the schema is small and stable.
5. **Native DO SQL, not Drizzle.** The design doc named Drizzle; this plan uses the native `ctx.storage.sql` API for all DO queries (synchronous, zero ORM ambiguity, one fewer dependency). Row shapes are plain TypeScript interfaces in `workers/do/schema.ts`. Defensible PoC simplification — flagged here.

---

## File structure

```
taskloop/
├── wrangler.jsonc                  # Worker + DO + D1 + AI bindings, assets, migrations
├── vite.config.ts                 # Vite + React + Tailwind v4 + cloudflare plugin
├── vitest.config.ts               # workers pool (DO/worker) + jsdom (React) projects
├── tsconfig.json
├── package.json
├── CLAUDE.md                       # repo conventions, kept current as we build
│
├── shared/                        # isomorphic — imported by worker AND app
│   ├── result.ts                  # ApiResult<T>, ok(), err()
│   ├── ids.ts                     # newId() → uuidv7
│   ├── time.ts                    # nowSec(), slot time helpers
│   ├── constants.ts               # DAY defaults (slots, focus/break minutes)
│   └── schemas.ts                 # Zod: Intake, PlanResult, wire DTOs
│
├── workers/
│   ├── app.ts                     # Hono root: Access auth → resolve DO → mount routes → SPA fallback
│   ├── types.ts                   # Env interface (all bindings)
│   ├── auth.ts                    # Cloudflare Access JWT middleware (jose)
│   ├── users.ts                   # D1 user directory: email → DO id (JIT provision)
│   ├── do/
│   │   ├── TaskAgentDO.ts         # the per-person DO: state + RPC methods
│   │   ├── schema.ts              # row types (plain TS interfaces)
│   │   └── ddl.ts                 # CREATE TABLE IF NOT EXISTS statements
│   ├── agent/
│   │   ├── prompt.ts              # system + user prompt builders
│   │   └── plan.ts                # callModel(): AI run + Zod parse + retry
│   ├── scheduler/
│   │   └── place.ts               # deterministic slot placement (pure)
│   └── routes/
│       ├── tasks.ts               # POST /api/tasks, /answers, GET /api/tasks
│       ├── day.ts                 # GET /api/day, POST /api/schedule/reflow
│       └── blocks.ts              # POST/PATCH/DELETE /api/blocks (human)
│
├── app/                           # React SPA
│   ├── main.tsx                   # router root
│   ├── api.ts                     # typed fetch client over ApiResult<T>
│   ├── routes/Day.tsx             # the day view: calendar + intake + backlog
│   └── components/
│       ├── Calendar.tsx           # 8-slot day grid, renders blocks + confidence
│       ├── IntakeForm.tsx         # structured task capture
│       ├── ClarifyPanel.tsx       # renders agent clarifying questions
│       └── Backlog.tsx            # unscheduled subtasks
│
└── tests/
    ├── shared/                    # pure-unit tests (place, schemas, helpers)
    ├── worker/                    # DO + route integration (workers pool)
    └── app/                       # component tests (jsdom)
```

**Responsibility boundaries:** `shared/` is pure and dependency-light (no Workers/DOM globals) so it imports cleanly into both runtimes. `scheduler/place.ts` and `shared/schemas.ts` are the deterministic, heavily-tested core. `do/TaskAgentDO.ts` is the only thing that touches storage. `agent/` is the only thing that touches Workers AI. Routes are thin: validate → call DO → wrap in `ApiResult`.

---

## Phase A — Scaffolding & shared core

### Task A1: Scaffold the Cloudflare + React Router project

**Files:**
- Create: project skeleton via official template, then trimmed.

- [ ] **Step 1: Scaffold from the Cloudflare React + Vite + Workers template**

```bash
npm create cloudflare@latest taskloop -- --framework=react --no-deploy --no-git
cd taskloop
```
This template wires a Worker entry, the `@cloudflare/vite-plugin`, and a static-assets binding for the SPA — exactly the SPA-served-by-Worker shape this plan needs. (If prompts appear, accept TypeScript, decline deploy. Consult the `cloudflare` skill if the template flag names have changed.)

- [ ] **Step 2: Add project dependencies** (no `react-router` — single screen)

```bash
npm i hono zod jose uuidv7
npm i -D @cloudflare/vitest-pool-workers vitest @cloudflare/workers-types jsdom @testing-library/react @testing-library/jest-dom tailwindcss @tailwindcss/vite
```

- [ ] **Step 3: Verify the toolchain runs**

Run: `npm run dev`
Expected: dev server boots, default template page serves at the printed localhost URL. Stop it (Ctrl-C).

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: scaffold cloudflare react-router project with deps"
```

### Task A2: Configure bindings in `wrangler.jsonc`

**Files:**
- Modify: `wrangler.jsonc`

- [ ] **Step 1: Declare the DO, D1, AI, and assets bindings**

Merge these into `wrangler.jsonc` (keep the template's `name`, `main`, `compatibility_date`; consult the `cloudflare` skill to confirm current key names):

```jsonc
{
  "compatibility_flags": ["nodejs_compat"],
  "durable_objects": {
    "bindings": [{ "name": "TASK_AGENT", "class_name": "TaskAgentDO" }]
  },
  "migrations": [
    { "tag": "v1", "new_sqlite_classes": ["TaskAgentDO"] }
  ],
  "d1_databases": [
    { "binding": "DB", "database_name": "taskloop", "database_id": "PLACEHOLDER_RUN_D1_CREATE" }
  ],
  "ai": { "binding": "AI" },
  "vars": {
    "ACCESS_TEAM_DOMAIN": "https://YOURTEAM.cloudflareaccess.com",
    "ACCESS_AUD": "set-via-wrangler-secret-or-var",
    "ALLOW_LOCAL_DEV_AUTH": "true"
  }
}
```

- [ ] **Step 2: Create the D1 database and paste its id**

```bash
npx wrangler d1 create taskloop
```
Copy the printed `database_id` into `wrangler.jsonc` replacing `PLACEHOLDER_RUN_D1_CREATE`.

- [ ] **Step 3: Create the users table in D1**

Create `migrations/d1/0001_users.sql`:

```sql
CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,
  email        TEXT NOT NULL UNIQUE,
  display_name TEXT,
  created_at   INTEGER NOT NULL
);
```

Apply locally:
```bash
npx wrangler d1 execute taskloop --local --file=migrations/d1/0001_users.sql
```

- [ ] **Step 4: Commit**

```bash
git add wrangler.jsonc migrations/d1/0001_users.sql
git commit -m "chore: declare DO, D1, AI bindings and users table"
```

### Task A3: Env types

**Files:**
- Create: `workers/types.ts`

- [ ] **Step 1: Define the Env interface**

```ts
import type { TaskAgentDO } from "./do/TaskAgentDO";

export interface Env {
  TASK_AGENT: DurableObjectNamespace<TaskAgentDO>;
  DB: D1Database;
  AI: Ai;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  ALLOW_LOCAL_DEV_AUTH?: string;
  ASSETS: Fetcher; // provided by the assets binding
}
```

- [ ] **Step 2: Commit**

```bash
git add workers/types.ts
git commit -m "chore: typed Env interface"
```

### Task A4: Shared result, id, and time helpers (TDD)

**Files:**
- Create: `shared/result.ts`, `shared/ids.ts`, `shared/time.ts`, `shared/constants.ts`
- Test: `tests/shared/helpers.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/shared/helpers.test.ts
import { describe, it, expect } from "vitest";
import { ok, err } from "../../shared/result";
import { newId } from "../../shared/ids";
import { nowSec } from "../../shared/time";
import { DAY } from "../../shared/constants";

describe("shared helpers", () => {
  it("ok/err build the ApiResult envelope", () => {
    expect(ok(42)).toEqual({ ok: true, data: 42 });
    expect(err("bad", "nope")).toEqual({ ok: false, error: { code: "bad", message: "nope" } });
  });
  it("newId returns sortable, unique uuidv7 strings", () => {
    const a = newId();
    const b = newId();
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(a).not.toEqual(b);
    expect([b, a].sort()).toEqual([a, b]); // time-ordered
  });
  it("nowSec returns integer epoch seconds", () => {
    const t = nowSec();
    expect(Number.isInteger(t)).toBe(true);
    expect(t).toBeGreaterThan(1_700_000_000);
  });
  it("DAY defaults match the spec time model", () => {
    expect(DAY).toEqual({ slots: 8, focusMin: 45, breakMin: 15, startTime: "09:00" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/helpers.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Write the implementations**

```ts
// shared/result.ts
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };
export const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });
export const err = (code: string, message: string): ApiResult<never> => ({
  ok: false,
  error: { code, message },
});
```

```ts
// shared/ids.ts
import { uuidv7 } from "uuidv7";
export const newId = (): string => uuidv7();
```

```ts
// shared/time.ts
export const nowSec = (): number => Math.floor(Date.now() / 1000);
```

```ts
// shared/constants.ts
export const DAY = {
  slots: 8,
  focusMin: 45,
  breakMin: 15,
  startTime: "09:00",
} as const;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/helpers.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add shared/result.ts shared/ids.ts shared/time.ts shared/constants.ts tests/shared/helpers.test.ts
git commit -m "feat: shared result, id, time, and day-constant helpers"
```

### Task A5: Vitest config (workers + jsdom projects)

**Files:**
- Create/modify: `vitest.config.ts`

- [ ] **Step 1: Configure two test projects**

```ts
// vitest.config.ts
import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig({
  test: {
    projects: [
      {
        // pure-unit + DO/worker integration
        test: {
          name: "worker",
          include: ["tests/shared/**/*.test.ts", "tests/worker/**/*.test.ts"],
          poolOptions: {
            workers: { wrangler: { configPath: "./wrangler.jsonc" } },
          },
        },
      },
      {
        test: {
          name: "app",
          include: ["tests/app/**/*.test.tsx"],
          environment: "jsdom",
        },
      },
    ],
  },
});
```
(Consult the `durable-objects` skill — section "testing with Vitest" — if the pool config keys differ in the installed version.)

- [ ] **Step 2: Verify both projects discover tests**

Run: `npx vitest run`
Expected: the Task A4 tests run under the `worker` project and PASS; `app` project reports no tests yet (ok).

- [ ] **Step 3: Commit**

```bash
git add vitest.config.ts
git commit -m "chore: vitest workers + jsdom test projects"
```

---

## Phase B — Data layer, DO, auth, intake

### Task B1: Row types and DDL

**Files:**
- Create: `workers/do/schema.ts`, `workers/do/ddl.ts`

- [ ] **Step 1: Define row interfaces**

```ts
// workers/do/schema.ts
export type TaskStatus = "captured" | "planned" | "scheduled" | "done";
export type Priority = "low" | "normal" | "high";
export type BlockOrigin = "agent" | "human";

export interface TaskRow {
  id: string;
  title: string;
  status: TaskStatus;
  estimated_blocks: number | null;
  priority: Priority;
  due_date: number | null;
  hard_constraint: string | null;
  blocked_by: string | null;   // stubbed, unused in v0
  overall_confidence: number | null;
  rationale: string | null;
  created_at: number;
}

export interface SubtaskRow {
  id: string;
  task_id: string;
  title: string;
  estimated_blocks: number;    // 1 or 2
  tags: string;                // JSON array string
  order_index: number;
  confidence: number;
  created_at: number;
}

export interface BlockRow {
  id: string;
  subtask_id: string | null;
  day: string;                 // YYYY-MM-DD
  slot_index: number;          // 0..7
  kind: "focus";
  origin: BlockOrigin;
  title: string;
  created_at: number;
}

export interface DayConfigRow {
  start_time: string;
  focus_min: number;
  break_min: number;
  slots: number;
}
```

- [ ] **Step 2: Write the DDL**

```ts
// workers/do/ddl.ts
// One statement per array entry — exec() is called per-statement (no reliance on
// multi-statement batching), each idempotent via IF NOT EXISTS.
export const DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'captured',
    estimated_blocks INTEGER,
    priority TEXT NOT NULL DEFAULT 'normal',
    due_date INTEGER,
    hard_constraint TEXT,
    blocked_by TEXT,
    overall_confidence REAL,
    rationale TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    title TEXT NOT NULL,
    estimated_blocks INTEGER NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    order_index INTEGER NOT NULL,
    confidence REAL NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS blocks (
    id TEXT PRIMARY KEY,
    subtask_id TEXT,
    day TEXT NOT NULL,
    slot_index INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'focus',
    origin TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS day_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    start_time TEXT NOT NULL,
    focus_min INTEGER NOT NULL,
    break_min INTEGER NOT NULL,
    slots INTEGER NOT NULL
  )`,
];
```

- [ ] **Step 3: Commit**

```bash
git add workers/do/schema.ts workers/do/ddl.ts
git commit -m "feat: DO row types and DDL"
```

### Task B2: `TaskAgentDO` skeleton — migrate + day config (TDD)

**Files:**
- Create: `workers/do/TaskAgentDO.ts`
- Test: `tests/worker/do-config.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/do-config.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

function stub() {
  const id = env.TASK_AGENT.idFromName("user-1");
  return env.TASK_AGENT.get(id);
}

describe("TaskAgentDO config", () => {
  it("seeds day_config with DAY defaults on first access", async () => {
    const cfg = await stub().getDayConfig();
    expect(cfg).toEqual({ start_time: "09:00", focus_min: 45, break_min: 15, slots: 8 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/do-config.test.ts`
Expected: FAIL — `TaskAgentDO` / `getDayConfig` not defined.

- [ ] **Step 3: Implement the DO skeleton**

```ts
// workers/do/TaskAgentDO.ts
import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";
import { DDL_STATEMENTS } from "./ddl";
import type { DayConfigRow } from "./schema";
import { DAY } from "../../shared/constants";

export class TaskAgentDO extends DurableObject<Env> {
  sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      for (const stmt of DDL_STATEMENTS) this.sql.exec(stmt);
      const row = this.sql.exec("SELECT COUNT(*) AS n FROM day_config").one() as { n: number };
      if (row.n === 0) {
        this.sql.exec(
          "INSERT INTO day_config (id, start_time, focus_min, break_min, slots) VALUES (1, ?, ?, ?, ?)",
          DAY.startTime, DAY.focusMin, DAY.breakMin, DAY.slots,
        );
      }
    });
  }

  async getDayConfig(): Promise<DayConfigRow> {
    return this.sql
      .exec("SELECT start_time, focus_min, break_min, slots FROM day_config WHERE id = 1")
      .one() as unknown as DayConfigRow;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/worker/do-config.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add workers/do/TaskAgentDO.ts tests/worker/do-config.test.ts
git commit -m "feat: TaskAgentDO skeleton with migrate and day config"
```

### Task B3: Intake schema + `createTask` / `getBacklog` (TDD)

**Files:**
- Modify: `shared/schemas.ts` (create), `workers/do/TaskAgentDO.ts`
- Test: `tests/worker/do-tasks.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/do-tasks.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

function stub(name: string) {
  return env.TASK_AGENT.get(env.TASK_AGENT.idFromName(name));
}

describe("TaskAgentDO createTask/getBacklog", () => {
  it("persists a captured task and lists it in the backlog", async () => {
    const s = stub("user-create");
    const task = await s.createTask({ title: "Write Q3 board update", priority: "high", due_date: null });
    expect(task.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(task.status).toBe("captured");
    expect(task.title).toBe("Write Q3 board update");

    const backlog = await s.getBacklog();
    expect(backlog.map((t) => t.id)).toContain(task.id);
  });

  it("rejects an empty title", async () => {
    const s = stub("user-bad");
    await expect(s.createTask({ title: "" } as any)).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/do-tasks.test.ts`
Expected: FAIL — `createTask` not defined.

- [ ] **Step 3: Add the intake schema**

```ts
// shared/schemas.ts
import { z } from "zod";

export const IntakeSchema = z.object({
  title: z.string().min(1).max(500),
  estimated_blocks: z.number().int().min(1).max(8).nullable().optional(),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  due_date: z.number().int().nullable().optional(),
  hard_constraint: z.string().max(500).nullable().optional(),
});
export type Intake = z.infer<typeof IntakeSchema>;
```

- [ ] **Step 4: Implement `createTask` and `getBacklog` on the DO**

```ts
// add imports at top of workers/do/TaskAgentDO.ts
import { IntakeSchema, type Intake } from "../../shared/schemas";
import type { TaskRow } from "./schema";
import { newId } from "../../shared/ids";
import { nowSec } from "../../shared/time";

// add as methods on the class:
async createTask(input: Intake): Promise<TaskRow> {
  const parsed = IntakeSchema.parse(input);
  const row: TaskRow = {
    id: newId(),
    title: parsed.title,
    status: "captured",
    estimated_blocks: parsed.estimated_blocks ?? null,
    priority: parsed.priority,
    due_date: parsed.due_date ?? null,
    hard_constraint: parsed.hard_constraint ?? null,
    blocked_by: null,
    overall_confidence: null,
    rationale: null,
    created_at: nowSec(),
  };
  this.sql.exec(
    `INSERT INTO tasks (id,title,status,estimated_blocks,priority,due_date,hard_constraint,blocked_by,overall_confidence,rationale,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    row.id, row.title, row.status, row.estimated_blocks, row.priority,
    row.due_date, row.hard_constraint, row.blocked_by, row.overall_confidence, row.rationale, row.created_at,
  );
  return row;
}

async getBacklog(): Promise<TaskRow[]> {
  return this.sql
    .exec("SELECT * FROM tasks WHERE status IN ('captured','planned') ORDER BY COALESCE(due_date, 9e18), created_at")
    .toArray() as unknown as TaskRow[];
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/worker/do-tasks.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add shared/schemas.ts workers/do/TaskAgentDO.ts tests/worker/do-tasks.test.ts
git commit -m "feat: intake schema + createTask/getBacklog on the DO"
```

### Task B4: Cloudflare Access auth middleware (TDD)

**Files:**
- Create: `workers/auth.ts`
- Test: `tests/worker/auth.test.ts`

- [ ] **Step 1: Write the failing test** (covers dev-bypass + missing-credential paths)

```ts
// tests/worker/auth.test.ts
import { describe, it, expect } from "vitest";
import { resolveEmail } from "../../workers/auth";

const baseEnv = {
  ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com",
  ACCESS_AUD: "aud-123",
} as any;

describe("resolveEmail", () => {
  it("uses the dev header when local dev auth is enabled", async () => {
    const env = { ...baseEnv, ALLOW_LOCAL_DEV_AUTH: "true" };
    const req = new Request("http://localhost/api/me", { headers: { "X-Dev-Email": "dev@x.com" } });
    expect(await resolveEmail(req, env)).toBe("dev@x.com");
  });

  it("ignores the dev header when local dev auth is disabled", async () => {
    const env = { ...baseEnv, ALLOW_LOCAL_DEV_AUTH: "false" };
    const req = new Request("http://localhost/api/me", { headers: { "X-Dev-Email": "dev@x.com" } });
    await expect(resolveEmail(req, env)).rejects.toThrow(/unauthorized/i);
  });

  it("rejects when no Access assertion is present in prod mode", async () => {
    const req = new Request("http://localhost/api/me");
    await expect(resolveEmail(req, baseEnv)).rejects.toThrow(/unauthorized/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/auth.test.ts`
Expected: FAIL — `resolveEmail` not defined.

- [ ] **Step 3: Implement the middleware helper**

```ts
// workers/auth.ts
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./types";

export class AuthError extends Error {
  constructor(msg = "unauthorized") {
    super(msg);
    this.name = "AuthError";
  }
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function jwks(teamDomain: string) {
  let set = jwksCache.get(teamDomain);
  if (!set) {
    set = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
    jwksCache.set(teamDomain, set);
  }
  return set;
}

/** Returns the authenticated email or throws AuthError. */
export async function resolveEmail(req: Request, env: Env): Promise<string> {
  if (env.ALLOW_LOCAL_DEV_AUTH === "true") {
    const dev = req.headers.get("X-Dev-Email");
    if (dev) return dev;
  }
  const token = req.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new AuthError();
  try {
    const { payload } = await jwtVerify(token, jwks(env.ACCESS_TEAM_DOMAIN), {
      audience: env.ACCESS_AUD,
    });
    const email = payload.email as string | undefined;
    if (!email) throw new AuthError();
    return email;
  } catch {
    throw new AuthError();
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/worker/auth.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add workers/auth.ts tests/worker/auth.test.ts
git commit -m "feat: Cloudflare Access auth middleware with dev bypass"
```

### Task B5: User directory in D1 (TDD)

**Files:**
- Create: `workers/users.ts`
- Test: `tests/worker/users.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/users.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { resolveUser } from "../../workers/users";

describe("resolveUser", () => {
  it("JIT-provisions on first sight and is idempotent by email", async () => {
    const a = await resolveUser(env as any, "carl@x.com");
    const b = await resolveUser(env as any, "carl@x.com");
    expect(a.id).toBe(b.id);
    expect(a.email).toBe("carl@x.com");
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
```

(Apply the D1 users migration to the test DB first if the harness needs it — see the `durable-objects`/`wrangler` skills for `--local` test DB setup. The `defineWorkersConfig` migrations option can auto-apply `migrations/d1`.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/users.test.ts`
Expected: FAIL — `resolveUser` not defined.

- [ ] **Step 3: Implement the directory**

```ts
// workers/users.ts
import type { Env } from "./types";
import { newId } from "../shared/ids";
import { nowSec } from "../shared/time";

export interface User { id: string; email: string; }

export async function resolveUser(env: Env, email: string): Promise<User> {
  const existing = await env.DB.prepare("SELECT id, email FROM users WHERE email = ?")
    .bind(email)
    .first<User>();
  if (existing) return existing;

  const id = newId();
  await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, email, email.split("@")[0], nowSec())
    .run();
  return { id, email };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/worker/users.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add workers/users.ts tests/worker/users.test.ts
git commit -m "feat: D1 user directory with JIT provisioning"
```

### Task B6: Hono app, DO resolution, and tasks routes (TDD)

**Files:**
- Create: `workers/app.ts`, `workers/routes/tasks.ts`
- Test: `tests/worker/routes-tasks.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/routes-tasks.test.ts
import { describe, it, expect } from "vitest";
import worker from "../../workers/app";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";

async function call(path: string, init: RequestInit = {}) {
  const req = new Request(`http://localhost${path}`, {
    ...init,
    headers: { "X-Dev-Email": "router@x.com", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, env as any, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

describe("tasks routes", () => {
  it("creates a task and returns it in the ApiResult envelope", async () => {
    const res = await call("/api/tasks", { method: "POST", body: JSON.stringify({ title: "Draft launch email" }) });
    expect(res.status).toBe(200);
    const body = await res.json<any>();
    expect(body.ok).toBe(true);
    expect(body.data.title).toBe("Draft launch email");
    expect(body.data.status).toBe("captured");
  });

  it("returns 401 when unauthenticated", async () => {
    const req = new Request("http://localhost/api/tasks", { method: "GET" });
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, { ...(env as any), ALLOW_LOCAL_DEV_AUTH: "false" }, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/routes-tasks.test.ts`
Expected: FAIL — no default export from `workers/app`.

- [ ] **Step 3: Implement the Hono app with auth + DO resolution**

```ts
// workers/app.ts
import { Hono } from "hono";
import type { Env } from "./types";
import { resolveEmail, AuthError } from "./auth";
import { resolveUser } from "./users";
import { tasksRoutes } from "./routes/tasks";

export { TaskAgentDO } from "./do/TaskAgentDO";

type Vars = { stub: DurableObjectStub<import("./do/TaskAgentDO").TaskAgentDO>; email: string };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();

// Auth + per-person DO resolution for every /api route.
app.use("/api/*", async (c, next) => {
  let email: string;
  try {
    email = await resolveEmail(c.req.raw, c.env);
  } catch (e) {
    if (e instanceof AuthError) return c.json({ ok: false, error: { code: "unauthorized", message: "unauthorized" } }, 401);
    throw e;
  }
  const user = await resolveUser(c.env, email);
  const stub = c.env.TASK_AGENT.get(c.env.TASK_AGENT.idFromName(user.id));
  c.set("email", email);
  c.set("stub", stub);
  await next();
});

app.route("/api", tasksRoutes);

// SPA fallback: anything non-/api serves the built assets.
app.get("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
```

```ts
// workers/routes/tasks.ts
import { Hono } from "hono";
import type { Env } from "../types";
import { ok, err } from "../../shared/result";
import { IntakeSchema } from "../../shared/schemas";

type Vars = { stub: DurableObjectStub<import("../do/TaskAgentDO").TaskAgentDO> };
export const tasksRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

tasksRoutes.post("/tasks", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = IntakeSchema.safeParse(json);
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  const task = await c.get("stub").createTask(parsed.data);
  return c.json(ok(task));
});

tasksRoutes.get("/tasks", async (c) => {
  const backlog = await c.get("stub").getBacklog();
  return c.json(ok(backlog));
});
```

- [ ] **Step 4: Point `main` at the Hono app**

In `wrangler.jsonc`, set `"main": "workers/app.ts"`. (The React Router template may have its own entry — replace it; the SPA is served via the `ASSETS` binding configured by the build.)

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/worker/routes-tasks.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Run the full suite + commit**

Run: `npx vitest run`
Expected: all Phase A + B tests PASS.

```bash
git add workers/app.ts workers/routes/tasks.ts wrangler.jsonc tests/worker/routes-tasks.test.ts
git commit -m "feat: Hono app with Access auth, DO resolution, tasks routes"
```

---

## Phase C — The agent loop

### Task C1: `PlanResult` contract (TDD)

**Files:**
- Modify: `shared/schemas.ts`
- Test: `tests/shared/plan-schema.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/shared/plan-schema.test.ts
import { describe, it, expect } from "vitest";
import { PlanResultSchema } from "../../shared/schemas";

describe("PlanResultSchema", () => {
  it("accepts a clarification result", () => {
    const r = PlanResultSchema.parse({ needs_clarification: true, questions: ["Which client?"] });
    expect(r.needs_clarification).toBe(true);
  });
  it("accepts a valid plan with 1- and 2-block subtasks", () => {
    const r = PlanResultSchema.parse({
      needs_clarification: false,
      subtasks: [
        { title: "Outline", estimated_blocks: 1, tags: ["writing"], confidence: 0.8 },
        { title: "Draft", estimated_blocks: 2, tags: ["writing"], confidence: 0.6 },
      ],
      overall_confidence: 0.7,
      rationale: "Two-step writing task.",
    });
    expect(r.needs_clarification).toBe(false);
  });
  it("rejects a subtask estimated above 2 blocks", () => {
    expect(() =>
      PlanResultSchema.parse({
        needs_clarification: false,
        subtasks: [{ title: "Big", estimated_blocks: 3, tags: [], confidence: 0.5 }],
        overall_confidence: 0.5,
        rationale: "x",
      }),
    ).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/plan-schema.test.ts`
Expected: FAIL — `PlanResultSchema` not exported.

- [ ] **Step 3: Add the contract to `shared/schemas.ts`**

```ts
// append to shared/schemas.ts
export const PlanSubtaskSchema = z.object({
  title: z.string().min(1).max(300),
  estimated_blocks: z.union([z.literal(1), z.literal(2)]), // >2 must be decomposed, so never appears
  tags: z.array(z.string().min(1).max(40)).max(8),
  confidence: z.number().min(0).max(1),
});
export type PlanSubtask = z.infer<typeof PlanSubtaskSchema>;

export const PlanResultSchema = z.discriminatedUnion("needs_clarification", [
  z.object({
    needs_clarification: z.literal(true),
    questions: z.array(z.string().min(1)).min(1).max(5),
  }),
  z.object({
    needs_clarification: z.literal(false),
    subtasks: z.array(PlanSubtaskSchema).min(1).max(8),
    overall_confidence: z.number().min(0).max(1),
    rationale: z.string().min(1).max(400),
  }),
]);
export type PlanResult = z.infer<typeof PlanResultSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/plan-schema.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add shared/schemas.ts tests/shared/plan-schema.test.ts
git commit -m "feat: PlanResult discriminated-union contract"
```

### Task C2: Prompt builder (TDD)

**Files:**
- Create: `workers/agent/prompt.ts`
- Test: `tests/shared/prompt.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/shared/prompt.test.ts
import { describe, it, expect } from "vitest";
import { buildMessages } from "../../workers/agent/prompt";

describe("buildMessages", () => {
  it("includes the task, the 2-block rule, and a JSON-only instruction", () => {
    const msgs = buildMessages({ title: "Plan the offsite", priority: "normal", due_date: null }, []);
    const system = msgs.find((m) => m.role === "system")!.content;
    const user = msgs.find((m) => m.role === "user")!.content;
    expect(system).toMatch(/more than 2 blocks/i);
    expect(system).toMatch(/json/i);
    expect(user).toContain("Plan the offsite");
  });
  it("appends prior clarification answers when present", () => {
    const msgs = buildMessages({ title: "X", priority: "low", due_date: null }, ["Audience: execs"]);
    const user = msgs.find((m) => m.role === "user")!.content;
    expect(user).toContain("Audience: execs");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/prompt.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the prompt builder**

```ts
// workers/agent/prompt.ts
import type { Intake } from "../../shared/schemas";

export interface ChatMessage { role: "system" | "user"; content: string; }

const SYSTEM = `You are TaskLoop's planning agent. You turn one work item into a schedulable plan.

Time model: the user works in 45-minute focus blocks. Estimate effort in BLOCKS, never minutes.
Decomposition rule: NEVER estimate a single subtask at more than 2 blocks. If the work is larger,
split it into multiple subtasks, each 1 or 2 blocks. Most knowledge work is one focused block or a
few separable things.

Only ask clarifying questions if the task is genuinely ambiguous and you cannot responsibly estimate
or decompose it. Prefer to proceed.

Respond with ONLY a single JSON object, no prose, no markdown fences. One of:
{"needs_clarification": true, "questions": ["..."]}
or
{"needs_clarification": false,
 "subtasks": [{"title": "...", "estimated_blocks": 1, "tags": ["..."], "confidence": 0.0}],
 "overall_confidence": 0.0,
 "rationale": "one sentence on what you decided and why"}`;

export function buildMessages(task: Intake, answers: string[]): ChatMessage[] {
  let user = `Task: ${task.title}\nPriority: ${task.priority}`;
  if (task.due_date) user += `\nDue (epoch sec): ${task.due_date}`;
  if (task.hard_constraint) user += `\nHard constraint: ${task.hard_constraint}`;
  if (task.estimated_blocks) user += `\nUser's own block estimate: ${task.estimated_blocks}`;
  if (answers.length) user += `\n\nClarification answers:\n- ${answers.join("\n- ")}`;
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: user },
  ];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/prompt.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add workers/agent/prompt.ts tests/shared/prompt.test.ts
git commit -m "feat: agent prompt builder"
```

### Task C3: `parseModelPlan` + `callModel` with retry (TDD)

**Files:**
- Create: `workers/agent/plan.ts`
- Test: `tests/shared/plan-call.test.ts`

- [ ] **Step 1: Write the failing test** (fake `ai`, no network)

```ts
// tests/shared/plan-call.test.ts
import { describe, it, expect, vi } from "vitest";
import { parseModelPlan, callModel } from "../../workers/agent/plan";

const goodPlan = JSON.stringify({
  needs_clarification: false,
  subtasks: [{ title: "Draft", estimated_blocks: 2, tags: ["writing"], confidence: 0.7 }],
  overall_confidence: 0.7,
  rationale: "single writing task",
});

describe("parseModelPlan", () => {
  it("parses a clean JSON object", () => {
    const r = parseModelPlan(goodPlan);
    expect(r.needs_clarification).toBe(false);
  });
  it("strips markdown fences and surrounding prose", () => {
    const r = parseModelPlan("Here you go:\n```json\n" + goodPlan + "\n```");
    expect(r.needs_clarification).toBe(false);
  });
  it("throws on a >2-block estimate", () => {
    const bad = JSON.stringify({ needs_clarification: false, subtasks: [{ title: "x", estimated_blocks: 5, tags: [], confidence: 0.5 }], overall_confidence: 0.5, rationale: "x" });
    expect(() => parseModelPlan(bad)).toThrow();
  });
});

describe("callModel", () => {
  it("returns a parsed plan on the first good response", async () => {
    const ai = { run: vi.fn().mockResolvedValue({ response: goodPlan }) };
    const r = await callModel(ai as any, [{ role: "user", content: "x" }]);
    expect(r.needs_clarification).toBe(false);
    expect(ai.run).toHaveBeenCalledTimes(1);
  });
  it("retries on a bad response then succeeds", async () => {
    const ai = { run: vi.fn()
      .mockResolvedValueOnce({ response: "not json" })
      .mockResolvedValueOnce({ response: goodPlan }) };
    const r = await callModel(ai as any, [{ role: "user", content: "x" }]);
    expect(r.needs_clarification).toBe(false);
    expect(ai.run).toHaveBeenCalledTimes(2);
  });
  it("throws after exhausting retries", async () => {
    const ai = { run: vi.fn().mockResolvedValue({ response: "never valid" }) };
    await expect(callModel(ai as any, [{ role: "user", content: "x" }])).rejects.toThrow();
    expect(ai.run).toHaveBeenCalledTimes(3);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/plan-call.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement parse + call**

```ts
// workers/agent/plan.ts
import { PlanResultSchema, type PlanResult } from "../../shared/schemas";
import type { ChatMessage } from "./prompt";

export const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** Extract the first JSON object from a model string and validate it. Throws on failure. */
export function parseModelPlan(raw: string): PlanResult {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) throw new Error("no JSON object in model output");
  const slice = raw.slice(start, end + 1);
  const obj = JSON.parse(slice);
  return PlanResultSchema.parse(obj);
}

/** Run the model, retrying parse failures up to 2 extra times (3 total). */
export async function callModel(ai: Ai, messages: ChatMessage[]): Promise<PlanResult> {
  let lastErr: unknown;
  const convo = [...messages];
  for (let attempt = 0; attempt < 3; attempt++) {
    const out = (await ai.run(MODEL, {
      messages: convo,
      max_tokens: 1024,
      temperature: 0.2,
    } as any)) as { response?: string };
    try {
      return parseModelPlan(out.response ?? "");
    } catch (e) {
      lastErr = e;
      convo.push({ role: "user", content: "Your previous reply was not valid JSON matching the schema. Reply with ONLY the JSON object." });
    }
  }
  throw new Error(`model did not return valid plan JSON after 3 attempts: ${String(lastErr)}`);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/plan-call.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add workers/agent/plan.ts tests/shared/plan-call.test.ts
git commit -m "feat: model JSON parsing and retrying callModel"
```

### Task C4: `applyPlan` persistence on the DO (TDD, deterministic)

**Files:**
- Modify: `workers/do/TaskAgentDO.ts`
- Test: `tests/worker/do-applyplan.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/do-applyplan.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

const stub = (n: string) => env.TASK_AGENT.get(env.TASK_AGENT.idFromName(n));

describe("applyPlan", () => {
  it("writes subtasks, sets status=planned, stores confidence + rationale", async () => {
    const s = stub("apply-1");
    const task = await s.createTask({ title: "Ship newsletter" });
    const subtasks = await s.applyPlan(task.id, {
      needs_clarification: false,
      subtasks: [
        { title: "Write copy", estimated_blocks: 2, tags: ["writing"], confidence: 0.7 },
        { title: "Build template", estimated_blocks: 1, tags: ["html"], confidence: 0.9 },
      ],
      overall_confidence: 0.8,
      rationale: "Two-part marketing task.",
    });
    expect(subtasks).toHaveLength(2);
    expect(subtasks[0].order_index).toBe(0);
    expect(subtasks[1].order_index).toBe(1);

    const backlog = await s.getBacklog();
    const updated = backlog.find((t) => t.id === task.id)!;
    expect(updated.status).toBe("planned");
    expect(updated.overall_confidence).toBeCloseTo(0.8);
    expect(updated.rationale).toBe("Two-part marketing task.");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/do-applyplan.test.ts`
Expected: FAIL — `applyPlan` not defined.

- [ ] **Step 3: Implement `applyPlan` and a `getSubtasks` helper on the DO**

```ts
// add imports to workers/do/TaskAgentDO.ts
import type { PlanResult } from "../../shared/schemas";
import type { SubtaskRow } from "./schema";

// methods on the class:
async applyPlan(taskId: string, plan: PlanResult): Promise<SubtaskRow[]> {
  if (plan.needs_clarification) throw new Error("applyPlan called with a clarification result");
  const created: SubtaskRow[] = [];
  plan.subtasks.forEach((st, i) => {
    const row: SubtaskRow = {
      id: newId(),
      task_id: taskId,
      title: st.title,
      estimated_blocks: st.estimated_blocks,
      tags: JSON.stringify(st.tags),
      order_index: i,
      confidence: st.confidence,
      created_at: nowSec(),
    };
    this.sql.exec(
      `INSERT INTO subtasks (id,task_id,title,estimated_blocks,tags,order_index,confidence,created_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      row.id, row.task_id, row.title, row.estimated_blocks, row.tags, row.order_index, row.confidence, row.created_at,
    );
    created.push(row);
  });
  this.sql.exec(
    "UPDATE tasks SET status='planned', overall_confidence=?, rationale=? WHERE id=?",
    plan.overall_confidence, plan.rationale, taskId,
  );
  return created;
}

async getSubtasks(taskId: string): Promise<SubtaskRow[]> {
  return this.sql.exec("SELECT * FROM subtasks WHERE task_id=? ORDER BY order_index", taskId)
    .toArray() as unknown as SubtaskRow[];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/worker/do-applyplan.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add workers/do/TaskAgentDO.ts tests/worker/do-applyplan.test.ts
git commit -m "feat: applyPlan persists subtasks and updates task"
```

### Task C5: `planTask` wiring + routes (live-AI integration, opt-in)

**Files:**
- Modify: `workers/do/TaskAgentDO.ts`, `workers/routes/tasks.ts`
- Test: `tests/worker/plan-integration.test.ts`

- [ ] **Step 1: Implement `planTask` on the DO**

```ts
// add imports to workers/do/TaskAgentDO.ts
import { buildMessages } from "../agent/prompt";
import { callModel } from "../agent/plan";
import type { PlanResult } from "../../shared/schemas";

// method on the class:
/** Run the model for a captured task. Returns the PlanResult; persists subtasks if it is a plan. */
async planTask(taskId: string, answers: string[] = []): Promise<PlanResult> {
  const task = this.sql.exec("SELECT * FROM tasks WHERE id=?", taskId).one() as unknown as TaskRow;
  const intake = {
    title: task.title,
    priority: task.priority,
    due_date: task.due_date,
    hard_constraint: task.hard_constraint,
    estimated_blocks: task.estimated_blocks,
  };
  const result = await callModel(this.env.AI, buildMessages(intake as any, answers));
  if (!result.needs_clarification) {
    await this.applyPlan(taskId, result);
  }
  return result;
}
```

- [ ] **Step 2: Wire `planTask` into the routes**

```ts
// replace the POST /tasks handler body in workers/routes/tasks.ts, and add /tasks/:id/answers
tasksRoutes.post("/tasks", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = IntakeSchema.safeParse(json);
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  const stub = c.get("stub");
  const task = await stub.createTask(parsed.data);
  const plan = await stub.planTask(task.id);
  return c.json(ok({ task, plan }));
});

tasksRoutes.post("/tasks/:id/answers", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<{ answers?: string[] }>().catch(() => ({ answers: [] }));
  const plan = await c.get("stub").planTask(id, body.answers ?? []);
  return c.json(ok({ taskId: id, plan }));
});
```

- [ ] **Step 3: Write the opt-in live integration test**

```ts
// tests/worker/plan-integration.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

const RUN = (env as any).RUN_AI_TESTS === "true";
const stub = (n: string) => env.TASK_AGENT.get(env.TASK_AGENT.idFromName(n));

describe.skipIf(!RUN)("planTask (live Workers AI)", () => {
  it("decomposes a multi-step task into 1–2 block subtasks", async () => {
    const s = stub("live-1");
    const task = await s.createTask({ title: "Plan and run a 3-day team offsite" });
    const plan = await s.planTask(task.id);
    if (!plan.needs_clarification) {
      expect(plan.subtasks.length).toBeGreaterThan(0);
      for (const st of plan.subtasks) expect(st.estimated_blocks).toBeLessThanOrEqual(2);
    }
  });
});
```

- [ ] **Step 4: Run the deterministic suite (skips live AI)**

Run: `npx vitest run`
Expected: all PASS; the live-AI test is skipped (no `RUN_AI_TESTS`).

- [ ] **Step 5: Manually verify the live path once**

Run: `npx wrangler dev` then in another shell:
```bash
curl -s -X POST http://localhost:8787/api/tasks \
  -H 'X-Dev-Email: you@x.com' -H 'Content-Type: application/json' \
  -d '{"title":"Plan and run a 3-day team offsite"}' | jq
```
Expected: an `ApiResult` with `data.plan.subtasks` each at 1–2 blocks, or a `needs_clarification` result. Report the actual output.

- [ ] **Step 6: Commit**

```bash
git add workers/do/TaskAgentDO.ts workers/routes/tasks.ts tests/worker/plan-integration.test.ts
git commit -m "feat: planTask wiring with clarify/decompose loop and routes"
```

---

## Phase D — Scheduler + calendar

### Task D1: Slot-time helper (TDD)

**Files:**
- Modify: `shared/time.ts`
- Test: `tests/shared/slots.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/shared/slots.test.ts
import { describe, it, expect } from "vitest";
import { slotTime, todayUTC } from "../../shared/time";

describe("slotTime", () => {
  it("computes focus windows on a 60-minute cadence (45 focus + 15 break)", () => {
    expect(slotTime("09:00", 0, 45, 15)).toEqual({ start: "09:00", end: "09:45" });
    expect(slotTime("09:00", 1, 45, 15)).toEqual({ start: "10:00", end: "10:45" });
    expect(slotTime("09:00", 7, 45, 15)).toEqual({ start: "16:00", end: "16:45" });
  });
});

describe("todayUTC", () => {
  it("returns a YYYY-MM-DD string", () => {
    expect(todayUTC()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/slots.test.ts`
Expected: FAIL — `slotTime` / `todayUTC` not exported.

- [ ] **Step 3: Implement the helpers**

```ts
// append to shared/time.ts
const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (mins: number) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

export function slotTime(startTime: string, slotIndex: number, focusMin: number, breakMin: number) {
  const [h, m] = startTime.split(":").map(Number);
  const base = h * 60 + m + slotIndex * (focusMin + breakMin);
  return { start: fmt(base), end: fmt(base + focusMin) };
}

export const todayUTC = (): string => new Date().toISOString().slice(0, 10);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/slots.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add shared/time.ts tests/shared/slots.test.ts
git commit -m "feat: slot-time and todayUTC helpers"
```

### Task D2: `place()` — deterministic scheduler (TDD, the core)

**Files:**
- Create: `workers/scheduler/place.ts`
- Test: `tests/shared/place.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/shared/place.test.ts
import { describe, it, expect } from "vitest";
import { place, type Placeable } from "../../workers/scheduler/place";

const item = (id: string, blocks: 1 | 2, dueDate: number | null, createdAt: number): Placeable =>
  ({ subtaskId: id, blocks, dueDate, createdAt });

describe("place", () => {
  it("places a single 1-block item at the first free slot", () => {
    const r = place([item("a", 1, null, 1)], [], 8);
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [0] }]);
    expect(r.backlog).toEqual([]);
  });

  it("places sequential 1-block items in adjacent slots", () => {
    const r = place([item("a", 1, null, 1), item("b", 1, null, 2)], [], 8);
    expect(r.placements).toEqual([
      { subtaskId: "a", slotIndices: [0] },
      { subtaskId: "b", slotIndices: [1] },
    ]);
  });

  it("places a 2-block item in consecutive slots", () => {
    const r = place([item("a", 2, null, 1)], [], 8);
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [0, 1] }]);
  });

  it("skips human-occupied slots", () => {
    const r = place([item("a", 1, null, 1)], [0], 8); // slot 0 taken by a human
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [1] }]);
  });

  it("never straddles an occupied slot for a 2-block item", () => {
    const r = place([item("a", 2, null, 1)], [1], 8); // 0 free, 1 taken
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [2, 3] }]);
  });

  it("orders by due date, then FIFO", () => {
    // b is due sooner though created later -> b first
    const r = place([item("a", 1, 2000, 1), item("b", 1, 1000, 2)], [], 8);
    expect(r.placements[0].subtaskId).toBe("b");
    expect(r.placements[1].subtaskId).toBe("a");
  });

  it("overflows to the backlog when the day is full", () => {
    const items = Array.from({ length: 9 }, (_, i) => item(`s${i}`, 1, null, i));
    const r = place(items, [], 8);
    expect(r.placements).toHaveLength(8);
    expect(r.backlog).toEqual(["s8"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/place.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `place`**

```ts
// workers/scheduler/place.ts
export interface Placeable {
  subtaskId: string;
  blocks: 1 | 2;
  dueDate: number | null;
  createdAt: number;
}
export interface Placement { subtaskId: string; slotIndices: number[]; }
export interface PlaceResult { placements: Placement[]; backlog: string[]; }

/** Find the earliest run of `n` consecutive free slots in [0,total). Returns the start, or -1. */
function firstFreeRun(taken: Set<number>, n: number, total: number): number {
  for (let i = 0; i + n <= total; i++) {
    let ok = true;
    for (let k = 0; k < n; k++) if (taken.has(i + k)) { ok = false; break; }
    if (ok) return i;
  }
  return -1;
}

export function place(items: Placeable[], occupied: number[], totalSlots: number): PlaceResult {
  const taken = new Set<number>(occupied);
  const ordered = [...items].sort(
    (a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity) || a.createdAt - b.createdAt,
  );
  const placements: Placement[] = [];
  const backlog: string[] = [];
  for (const it of ordered) {
    const start = firstFreeRun(taken, it.blocks, totalSlots);
    if (start === -1) { backlog.push(it.subtaskId); continue; }
    const slotIndices: number[] = [];
    for (let k = 0; k < it.blocks; k++) { taken.add(start + k); slotIndices.push(start + k); }
    placements.push({ subtaskId: it.subtaskId, slotIndices });
  }
  return { placements, backlog };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/place.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add workers/scheduler/place.ts tests/shared/place.test.ts
git commit -m "feat: deterministic consecutive-slot scheduler"
```

### Task D3: `schedule()` + `getDay()` on the DO (TDD)

**Files:**
- Modify: `workers/do/TaskAgentDO.ts`
- Test: `tests/worker/do-schedule.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/do-schedule.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

const stub = (n: string) => env.TASK_AGENT.get(env.TASK_AGENT.idFromName(n));
const DAY = "2026-06-17";

const planFor = (titles: [string, 1 | 2][]) => ({
  needs_clarification: false as const,
  subtasks: titles.map(([t, b]) => ({ title: t, estimated_blocks: b, tags: [], confidence: 0.8 })),
  overall_confidence: 0.8,
  rationale: "test",
});

describe("schedule + getDay", () => {
  it("places agent blocks for planned subtasks and marks the task scheduled", async () => {
    const s = stub("sched-1");
    const task = await s.createTask({ title: "Two-parter" });
    await s.applyPlan(task.id, planFor([["Part A", 1], ["Part B", 2]]));

    const res = await s.schedule(DAY);
    expect(res.placed).toBe(2);

    const view = await s.getDay(DAY);
    expect(view.blocks).toHaveLength(3); // 1 + 2 slots
    expect(view.blocks.every((b) => b.origin === "agent")).toBe(true);
    expect(view.backlog).toHaveLength(0);

    const backlog = await s.getBacklog();
    expect(backlog.find((t) => t.id === task.id)).toBeUndefined(); // now 'scheduled'
  });

  it("leaves unplaceable subtasks in the backlog and does not overwrite human slots", async () => {
    const s = stub("sched-2");
    // human occupies slot 0
    await s.addHumanBlock({ day: DAY, slot_index: 0, title: "Standup" });
    const task = await s.createTask({ title: "Fill the day" });
    const many = Array.from({ length: 8 }, (_, i) => [`s${i}`, 1] as [string, 1]);
    await s.applyPlan(task.id, planFor(many));

    await s.schedule(DAY);
    const view = await s.getDay(DAY);
    // 1 human + 7 agent = 8 slots full; 1 subtask overflows to backlog
    expect(view.blocks.filter((b) => b.origin === "agent")).toHaveLength(7);
    expect(view.blocks.find((b) => b.slot_index === 0)!.origin).toBe("human");
    expect(view.backlog).toHaveLength(1);
  });
});
```

(`addHumanBlock` is implemented in Phase E Task E1; if executing strictly in order, move the human-slot assertion to E1's test and keep only the first case here. Both orderings are valid — the method is small and listed in E1.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/do-schedule.test.ts`
Expected: FAIL — `schedule` / `getDay` not defined.

- [ ] **Step 3: Implement `schedule` and `getDay`**

```ts
// add imports to workers/do/TaskAgentDO.ts
import { place, type Placeable } from "../scheduler/place";
import type { BlockRow } from "./schema";

export interface DayView {
  config: DayConfigRow;
  blocks: BlockRow[];
  backlog: SubtaskRow[];
}

// methods on the class:
async schedule(day: string): Promise<{ placed: number; backlog: number }> {
  const cfg = await this.getDayConfig();
  const occupied = (this.sql.exec("SELECT slot_index FROM blocks WHERE day=?", day).toArray() as { slot_index: number }[])
    .map((r) => r.slot_index);

  const rows = this.sql.exec(
    `SELECT s.id AS subtaskId, s.estimated_blocks AS blocks, s.title AS title,
            t.due_date AS dueDate, s.created_at AS createdAt
     FROM subtasks s JOIN tasks t ON t.id = s.task_id
     WHERE t.status = 'planned'
       AND s.id NOT IN (SELECT subtask_id FROM blocks WHERE subtask_id IS NOT NULL)`,
  ).toArray() as Array<Placeable & { title: string }>;

  const { placements, backlog } = place(rows, occupied, cfg.slots);
  for (const p of placements) {
    const title = rows.find((r) => r.subtaskId === p.subtaskId)!.title;
    for (const slot of p.slotIndices) {
      this.sql.exec(
        `INSERT INTO blocks (id,subtask_id,day,slot_index,kind,origin,title,created_at) VALUES (?,?,?,?,?,?,?,?)`,
        newId(), p.subtaskId, day, slot, "focus", "agent", title, nowSec(),
      );
    }
  }
  // A task is 'scheduled' once none of its subtasks remain unblocked.
  this.sql.exec(
    `UPDATE tasks SET status='scheduled'
     WHERE status='planned'
       AND id NOT IN (
         SELECT s.task_id FROM subtasks s
         WHERE s.id NOT IN (SELECT subtask_id FROM blocks WHERE subtask_id IS NOT NULL)
       )`,
  );
  return { placed: placements.length, backlog: backlog.length };
}

async getDay(day: string): Promise<DayView> {
  const config = await this.getDayConfig();
  const blocks = this.sql.exec("SELECT * FROM blocks WHERE day=? ORDER BY slot_index", day)
    .toArray() as unknown as BlockRow[];
  const backlog = this.sql.exec(
    `SELECT s.* FROM subtasks s JOIN tasks t ON t.id = s.task_id
     WHERE t.status = 'planned'
       AND s.id NOT IN (SELECT subtask_id FROM blocks WHERE subtask_id IS NOT NULL)
     ORDER BY COALESCE(t.due_date, 9e18), s.created_at`,
  ).toArray() as unknown as SubtaskRow[];
  return { config, blocks, backlog };
}
```

- [ ] **Step 4: Run test to verify it passes** (run case 1; case 2 after E1)

Run: `npx vitest run tests/worker/do-schedule.test.ts -t "marks the task scheduled"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add workers/do/TaskAgentDO.ts tests/worker/do-schedule.test.ts
git commit -m "feat: deterministic schedule + getDay on the DO"
```

### Task D4: Auto-schedule wiring + day routes (TDD)

**Files:**
- Modify: `workers/routes/tasks.ts`, `workers/app.ts`
- Create: `workers/routes/day.ts`
- Test: `tests/worker/routes-day.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/routes-day.test.ts
import { describe, it, expect } from "vitest";
import worker from "../../workers/app";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";

async function call(path: string, init: RequestInit = {}) {
  const req = new Request(`http://localhost${path}`, {
    ...init,
    headers: { "X-Dev-Email": "day@x.com", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, env as any, ctx);
  await waitOnExecutionContext(ctx);
  return res.json<any>();
}

describe("day route", () => {
  it("GET /api/day returns config, blocks, and backlog", async () => {
    const body = await call("/api/day?date=2026-06-17");
    expect(body.ok).toBe(true);
    expect(body.data.config.slots).toBe(8);
    expect(Array.isArray(body.data.blocks)).toBe(true);
    expect(Array.isArray(body.data.backlog)).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/routes-day.test.ts`
Expected: FAIL — `/api/day` not mounted.

- [ ] **Step 3: Add the day routes and mount them**

```ts
// workers/routes/day.ts
import { Hono } from "hono";
import type { Env } from "../types";
import { ok } from "../../shared/result";
import { todayUTC } from "../../shared/time";

type Vars = { stub: DurableObjectStub<import("../do/TaskAgentDO").TaskAgentDO> };
export const dayRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

dayRoutes.get("/day", async (c) => {
  const date = c.req.query("date") ?? todayUTC();
  return c.json(ok(await c.get("stub").getDay(date)));
});

dayRoutes.post("/schedule/reflow", async (c) => {
  const date = c.req.query("date") ?? todayUTC();
  const res = await c.get("stub").schedule(date);
  return c.json(ok({ ...res, day: await c.get("stub").getDay(date) }));
});
```

```ts
// in workers/app.ts, add the import and mount alongside tasksRoutes:
import { dayRoutes } from "./routes/day";
// ...
app.route("/api", tasksRoutes);
app.route("/api", dayRoutes);
```

- [ ] **Step 4: Make POST /api/tasks auto-schedule a confident plan**

```ts
// replace the POST /tasks handler in workers/routes/tasks.ts with this version
// (add: import { todayUTC } from "../../shared/time";)
tasksRoutes.post("/tasks", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = IntakeSchema.safeParse(json);
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  const date = c.req.query("date") ?? todayUTC();
  const stub = c.get("stub");
  const task = await stub.createTask(parsed.data);
  const plan = await stub.planTask(task.id);
  if (!plan.needs_clarification) await stub.schedule(date); // auto-block (Q4)
  return c.json(ok({ task, plan, day: await stub.getDay(date) }));
});
```

Also update `/tasks/:id/answers` to auto-schedule after a resolved clarification:

```ts
tasksRoutes.post("/tasks/:id/answers", async (c) => {
  const id = c.req.param("id");
  const date = c.req.query("date") ?? todayUTC();
  const body = await c.req.json<{ answers?: string[] }>().catch(() => ({ answers: [] }));
  const stub = c.get("stub");
  const plan = await stub.planTask(id, body.answers ?? []);
  if (!plan.needs_clarification) await stub.schedule(date);
  return c.json(ok({ taskId: id, plan, day: await stub.getDay(date) }));
});
```

- [ ] **Step 5: Run test to verify it passes + full suite**

Run: `npx vitest run`
Expected: all deterministic tests PASS.

- [ ] **Step 6: Commit**

```bash
git add workers/routes/day.ts workers/routes/tasks.ts workers/app.ts tests/worker/routes-day.test.ts
git commit -m "feat: day routes and auto-schedule on confident plans"
```

### Task D5: Frontend — day view, calendar, intake, backlog

**Files:**
- Create: `app/api.ts`, `app/routes/Day.tsx`, `app/components/Calendar.tsx`, `app/components/IntakeForm.tsx`, `app/components/ClarifyPanel.tsx`, `app/components/Backlog.tsx`, `app/main.tsx`
- Test: `tests/app/calendar.test.tsx`

- [ ] **Step 1: Write the failing component test**

```tsx
// tests/app/calendar.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Calendar } from "../../app/components/Calendar";

const config = { start_time: "09:00", focus_min: 45, break_min: 15, slots: 8 };

describe("Calendar", () => {
  it("renders 8 slot rows with their start times", () => {
    render(<Calendar config={config} blocks={[]} />);
    expect(screen.getByText("09:00")).toBeInTheDocument();
    expect(screen.getByText("16:00")).toBeInTheDocument();
  });

  it("renders a block in its slot with an origin badge", () => {
    render(
      <Calendar
        config={config}
        blocks={[{ id: "b1", subtask_id: "s1", day: "2026-06-17", slot_index: 1, kind: "focus", origin: "agent", title: "Draft copy", created_at: 0 }]}
      />,
    );
    expect(screen.getByText("Draft copy")).toBeInTheDocument();
    expect(screen.getByText(/agent/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/app/calendar.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the API client**

```ts
// app/api.ts
import type { ApiResult } from "../shared/result";

const devHeaders: Record<string, string> = import.meta.env.DEV ? { "X-Dev-Email": "dev@local" } : {};

async function unwrap<T>(res: Response): Promise<T> {
  const body = (await res.json()) as ApiResult<T>;
  if (!body.ok) throw new Error(body.error.message);
  return body.data;
}

export const api = {
  getDay: (date: string) => fetch(`/api/day?date=${date}`, { headers: devHeaders }).then(unwrap),
  createTask: (title: string, date: string, extra: Record<string, unknown> = {}) =>
    fetch(`/api/tasks?date=${date}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders },
      body: JSON.stringify({ title, ...extra }),
    }).then(unwrap),
  answer: (taskId: string, answers: string[], date: string) =>
    fetch(`/api/tasks/${taskId}/answers?date=${date}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders },
      body: JSON.stringify({ answers }),
    }).then(unwrap),
};
```

- [ ] **Step 4: Implement the Calendar component**

```tsx
// app/components/Calendar.tsx
import { slotTime } from "../../shared/time";
import type { BlockRow, DayConfigRow } from "../../workers/do/schema";

export function Calendar({ config, blocks }: { config: DayConfigRow; blocks: BlockRow[] }) {
  const bySlot = new Map(blocks.map((b) => [b.slot_index, b]));
  return (
    <div className="flex flex-col gap-1">
      {Array.from({ length: config.slots }, (_, i) => {
        const { start, end } = slotTime(config.start_time, i, config.focus_min, config.break_min);
        const block = bySlot.get(i);
        return (
          <div key={i} className="flex items-center gap-3 border-b border-zinc-200 py-2">
            <span className="w-12 text-sm tabular-nums text-zinc-500">{start}</span>
            {block ? (
              <div className={`flex-1 rounded-md px-3 py-2 text-sm ${block.origin === "agent" ? "bg-indigo-50" : "bg-emerald-50"}`}>
                <span>{block.title}</span>
                <span className="ml-2 rounded bg-white/70 px-1.5 py-0.5 text-xs uppercase text-zinc-500">{block.origin}</span>
              </div>
            ) : (
              <div className="flex-1 text-xs text-zinc-300">{start}–{end} · free</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 5: Implement Backlog, ClarifyPanel, IntakeForm, Day route, and main**

```tsx
// app/components/Backlog.tsx
import type { SubtaskRow } from "../../workers/do/schema";
export function Backlog({ items }: { items: SubtaskRow[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-zinc-600">Backlog (didn't fit today)</h3>
      <ul className="space-y-1">
        {items.map((s) => (
          <li key={s.id} className="rounded bg-zinc-100 px-3 py-1.5 text-sm">{s.title} · {s.estimated_blocks}b</li>
        ))}
      </ul>
    </div>
  );
}
```

```tsx
// app/components/ClarifyPanel.tsx
import { useState } from "react";
export function ClarifyPanel({ questions, onSubmit }: { questions: string[]; onSubmit: (answers: string[]) => void }) {
  const [answers, setAnswers] = useState<string[]>(questions.map(() => ""));
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
      <p className="mb-2 text-sm font-medium text-amber-800">A couple of quick questions:</p>
      {questions.map((q, i) => (
        <div key={i} className="mb-2">
          <label className="block text-sm text-zinc-700">{q}</label>
          <input
            className="mt-1 w-full rounded border px-2 py-1 text-sm"
            value={answers[i]}
            onChange={(e) => setAnswers((a) => a.map((v, j) => (j === i ? e.target.value : v)))}
          />
        </div>
      ))}
      <button className="rounded bg-amber-600 px-3 py-1.5 text-sm text-white" onClick={() => onSubmit(answers)}>
        Submit answers
      </button>
    </div>
  );
}
```

```tsx
// app/components/IntakeForm.tsx
import { useState } from "react";
export function IntakeForm({ onSubmit }: { onSubmit: (title: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => { e.preventDefault(); if (title.trim()) { onSubmit(title.trim()); setTitle(""); } }}
    >
      <input
        className="flex-1 rounded border px-3 py-2 text-sm"
        placeholder="What do you need to get done?"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white">Add</button>
    </form>
  );
}
```

```tsx
// app/routes/Day.tsx
import { useEffect, useState } from "react";
import { api } from "../api";
import { todayUTC } from "../../shared/time";
import { Calendar } from "../components/Calendar";
import { Backlog } from "../components/Backlog";
import { IntakeForm } from "../components/IntakeForm";
import { ClarifyPanel } from "../components/ClarifyPanel";

export function Day() {
  const date = todayUTC();
  const [day, setDay] = useState<any>(null);
  const [pending, setPending] = useState<{ taskId: string; questions: string[] } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const refresh = () => api.getDay(date).then(setDay);
  useEffect(() => { refresh(); }, []);

  async function addTask(title: string) {
    setBanner(null);
    const res: any = await api.createTask(title, date);
    handlePlan(res);
  }
  async function submitAnswers(answers: string[]) {
    if (!pending) return;
    const res: any = await api.answer(pending.taskId, answers, date);
    setPending(null);
    handlePlan(res);
  }
  function handlePlan(res: any) {
    if (res.plan?.needs_clarification) {
      setPending({ taskId: res.task?.id ?? res.taskId, questions: res.plan.questions });
    } else if (res.plan) {
      setBanner(`Scheduled · confidence ${Math.round((res.plan.overall_confidence ?? 0) * 100)}% · ${res.plan.rationale}`);
    }
    if (res.day) setDay(res.day);
  }

  if (!day) return <div className="p-6 text-sm text-zinc-400">Loading…</div>;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-lg font-semibold">Today · {date}</h1>
      <IntakeForm onSubmit={addTask} />
      {pending && <ClarifyPanel questions={pending.questions} onSubmit={submitAnswers} />}
      {banner && <div className="rounded-md bg-indigo-50 px-3 py-2 text-sm text-indigo-800">{banner}</div>}
      <Calendar config={day.config} blocks={day.blocks} />
      <Backlog items={day.backlog} />
    </div>
  );
}
```

```tsx
// app/main.tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Day } from "./routes/Day";
import "./index.css"; // Tailwind entry (see the cloudflare/Tailwind v4 setup)

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Day />
  </StrictMode>,
);
```

- [ ] **Step 6: Run the component test**

Run: `npx vitest run tests/app/calendar.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 7: Verify in the browser**

Run: `npm run dev`, open the printed localhost URL. Add a task like "Plan and run a 3-day team offsite", confirm focus blocks appear in the day grid with a confidence banner. (Per global CLAUDE.md: open it and confirm it renders before declaring done.)

- [ ] **Step 8: Commit**

```bash
git add app/ tests/app/calendar.test.tsx
git commit -m "feat: day view UI — calendar, intake, clarify, backlog"
```

---

## Phase E — Human edit path (asymmetric permissions)

### Task E1: `addHumanBlock` + POST /api/blocks (TDD)

**Files:**
- Modify: `workers/do/TaskAgentDO.ts`, `workers/app.ts`
- Create: `workers/routes/blocks.ts`
- Test: `tests/worker/do-blocks.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/do-blocks.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

const stub = (n: string) => env.TASK_AGENT.get(env.TASK_AGENT.idFromName(n));
const DAY = "2026-06-18";

describe("human blocks", () => {
  it("addHumanBlock creates a block with origin=human and no subtask", async () => {
    const s = stub("hb-1");
    const b = await s.addHumanBlock({ day: DAY, slot_index: 2, title: "Lunch with Sam" });
    expect(b.origin).toBe("human");
    expect(b.subtask_id).toBeNull();
    expect(b.slot_index).toBe(2);
  });

  it("rejects a second block in an occupied slot", async () => {
    const s = stub("hb-2");
    await s.addHumanBlock({ day: DAY, slot_index: 0, title: "A" });
    await expect(s.addHumanBlock({ day: DAY, slot_index: 0, title: "B" })).rejects.toThrow(/occupied/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/do-blocks.test.ts`
Expected: FAIL — `addHumanBlock` not defined.

- [ ] **Step 3: Implement `addHumanBlock` (and a slot-occupancy guard) on the DO**

```ts
// method on the class in workers/do/TaskAgentDO.ts
private slotTaken(day: string, slot: number, exceptId?: string): boolean {
  const rows = this.sql.exec(
    "SELECT id FROM blocks WHERE day=? AND slot_index=?", day, slot,
  ).toArray() as { id: string }[];
  return rows.some((r) => r.id !== exceptId);
}

async addHumanBlock(input: { day: string; slot_index: number; title: string }): Promise<BlockRow> {
  if (this.slotTaken(input.day, input.slot_index)) throw new Error("slot occupied");
  const row: BlockRow = {
    id: newId(),
    subtask_id: null,
    day: input.day,
    slot_index: input.slot_index,
    kind: "focus",
    origin: "human",
    title: input.title,
    created_at: nowSec(),
  };
  this.sql.exec(
    `INSERT INTO blocks (id,subtask_id,day,slot_index,kind,origin,title,created_at) VALUES (?,?,?,?,?,?,?,?)`,
    row.id, row.subtask_id, row.day, row.slot_index, row.kind, row.origin, row.title, row.created_at,
  );
  return row;
}
```

- [ ] **Step 4: Add the blocks route and mount it**

```ts
// workers/routes/blocks.ts
import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../types";
import { ok, err } from "../../shared/result";

type Vars = { stub: DurableObjectStub<import("../do/TaskAgentDO").TaskAgentDO> };
export const blockRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

const CreateBlock = z.object({ day: z.string(), slot_index: z.number().int().min(0), title: z.string().min(1) });

blockRoutes.post("/blocks", async (c) => {
  const parsed = CreateBlock.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  try {
    return c.json(ok(await c.get("stub").addHumanBlock(parsed.data)));
  } catch (e) {
    return c.json(err("conflict", (e as Error).message), 409);
  }
});
```

```ts
// in workers/app.ts add:
import { blockRoutes } from "./routes/blocks";
app.route("/api", blockRoutes);
```

- [ ] **Step 5: Run test + commit**

Run: `npx vitest run tests/worker/do-blocks.test.ts`
Expected: PASS (2 tests).

```bash
git add workers/do/TaskAgentDO.ts workers/routes/blocks.ts workers/app.ts tests/worker/do-blocks.test.ts
git commit -m "feat: human block creation with occupancy guard"
```

- [ ] **Step 6: Run the deferred Task D3 case 2**

Run: `npx vitest run tests/worker/do-schedule.test.ts`
Expected: both cases now PASS (`addHumanBlock` exists).

### Task E2: `moveBlock` + PATCH /api/blocks/:id (TDD)

**Files:**
- Modify: `workers/do/TaskAgentDO.ts`, `workers/routes/blocks.ts`
- Test: `tests/worker/do-moveblock.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/do-moveblock.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

const stub = (n: string) => env.TASK_AGENT.get(env.TASK_AGENT.idFromName(n));
const DAY = "2026-06-19";

describe("moveBlock", () => {
  it("moves a block to a free slot and stamps origin=human", async () => {
    const s = stub("mv-1");
    const b = await s.addHumanBlock({ day: DAY, slot_index: 0, title: "Move me" });
    const moved = await s.moveBlock({ id: b.id, day: DAY, slot_index: 3 });
    expect(moved.slot_index).toBe(3);
    expect(moved.origin).toBe("human");
  });

  it("rejects moving onto an occupied slot", async () => {
    const s = stub("mv-2");
    const a = await s.addHumanBlock({ day: DAY, slot_index: 0, title: "A" });
    await s.addHumanBlock({ day: DAY, slot_index: 1, title: "B" });
    await expect(s.moveBlock({ id: a.id, day: DAY, slot_index: 1 })).rejects.toThrow(/occupied/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/do-moveblock.test.ts`
Expected: FAIL — `moveBlock` not defined.

- [ ] **Step 3: Implement `moveBlock`** (a human edit always becomes ground truth → `origin='human'`)

```ts
// method on the class in workers/do/TaskAgentDO.ts
async moveBlock(input: { id: string; day: string; slot_index: number }): Promise<BlockRow> {
  if (this.slotTaken(input.day, input.slot_index, input.id)) throw new Error("slot occupied");
  this.sql.exec(
    "UPDATE blocks SET day=?, slot_index=?, origin='human' WHERE id=?",
    input.day, input.slot_index, input.id,
  );
  const row = this.sql.exec("SELECT * FROM blocks WHERE id=?", input.id).one();
  if (!row) throw new Error("block not found");
  return row as unknown as BlockRow;
}
```

- [ ] **Step 4: Add the PATCH route**

```ts
// in workers/routes/blocks.ts add:
const MoveBlock = z.object({ day: z.string(), slot_index: z.number().int().min(0) });

blockRoutes.patch("/blocks/:id", async (c) => {
  const parsed = MoveBlock.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  try {
    return c.json(ok(await c.get("stub").moveBlock({ id: c.req.param("id"), ...parsed.data })));
  } catch (e) {
    return c.json(err("conflict", (e as Error).message), 409);
  }
});
```

- [ ] **Step 5: Run test + commit**

Run: `npx vitest run tests/worker/do-moveblock.test.ts`
Expected: PASS (2 tests).

```bash
git add workers/do/TaskAgentDO.ts workers/routes/blocks.ts tests/worker/do-moveblock.test.ts
git commit -m "feat: human moveBlock with occupancy guard"
```

### Task E3: `deleteBlock` + DELETE /api/blocks/:id (TDD)

**Files:**
- Modify: `workers/do/TaskAgentDO.ts`, `workers/routes/blocks.ts`
- Test: `tests/worker/do-deleteblock.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// tests/worker/do-deleteblock.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

const stub = (n: string) => env.TASK_AGENT.get(env.TASK_AGENT.idFromName(n));
const DAY = "2026-06-20";

describe("deleteBlock", () => {
  it("removes the block from the day", async () => {
    const s = stub("del-1");
    const b = await s.addHumanBlock({ day: DAY, slot_index: 4, title: "Cancel me" });
    const res = await s.deleteBlock(b.id);
    expect(res.deleted).toBe(true);
    const view = await s.getDay(DAY);
    expect(view.blocks.find((x) => x.id === b.id)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/worker/do-deleteblock.test.ts`
Expected: FAIL — `deleteBlock` not defined.

- [ ] **Step 3: Implement `deleteBlock`**

```ts
// method on the class in workers/do/TaskAgentDO.ts
async deleteBlock(id: string): Promise<{ deleted: boolean }> {
  this.sql.exec("DELETE FROM blocks WHERE id=?", id);
  return { deleted: true };
}
```

- [ ] **Step 4: Add the DELETE route**

```ts
// in workers/routes/blocks.ts add:
blockRoutes.delete("/blocks/:id", async (c) => {
  return c.json(ok(await c.get("stub").deleteBlock(c.req.param("id"))));
});
```

- [ ] **Step 5: Run test + commit**

Run: `npx vitest run tests/worker/do-deleteblock.test.ts`
Expected: PASS.

```bash
git add workers/do/TaskAgentDO.ts workers/routes/blocks.ts tests/worker/do-deleteblock.test.ts
git commit -m "feat: human deleteBlock (cancel)"
```

### Task E4: `deleteBlock` only the agent cannot edit — asymmetry guarantee (TDD)

**Files:**
- Test: `tests/worker/permission-asymmetry.test.ts`

This codifies spec §3: the scheduler creates blocks but never moves/deletes, and human-created blocks are untouched by scheduling.

- [ ] **Step 1: Write the test**

```ts
// tests/worker/permission-asymmetry.test.ts
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

const stub = (n: string) => env.TASK_AGENT.get(env.TASK_AGENT.idFromName(n));
const DAY = "2026-06-21";

const plan = (titles: [string, 1 | 2][]) => ({
  needs_clarification: false as const,
  subtasks: titles.map(([t, b]) => ({ title: t, estimated_blocks: b, tags: [], confidence: 0.8 })),
  overall_confidence: 0.8,
  rationale: "x",
});

describe("permission asymmetry (spec §3)", () => {
  it("scheduling never modifies or evicts a human block", async () => {
    const s = stub("asym-1");
    const human = await s.addHumanBlock({ day: DAY, slot_index: 0, title: "Protected meeting" });

    const task = await s.createTask({ title: "Agent work" });
    await s.applyPlan(task.id, plan([["A", 1], ["B", 2]]));
    await s.schedule(DAY);

    const view = await s.getDay(DAY);
    const stillThere = view.blocks.find((b) => b.id === human.id)!;
    expect(stillThere).toBeDefined();
    expect(stillThere.origin).toBe("human");
    expect(stillThere.slot_index).toBe(0);
    expect(stillThere.title).toBe("Protected meeting");

    // every agent block sits in a different slot than the human block
    const agentSlots = view.blocks.filter((b) => b.origin === "agent").map((b) => b.slot_index);
    expect(agentSlots).not.toContain(0);
  });
});
```

- [ ] **Step 2: Run the test**

Run: `npx vitest run tests/worker/permission-asymmetry.test.ts`
Expected: PASS (the scheduler reads `occupied` and only INSERTs agent rows; it has no UPDATE/DELETE of existing blocks).

- [ ] **Step 3: Commit**

```bash
git add tests/worker/permission-asymmetry.test.ts
git commit -m "test: assert scheduler never touches human blocks (spec §3)"
```

### Task E5: Wire human edits into the calendar UI

**Files:**
- Modify: `app/api.ts`, `app/components/Calendar.tsx`, `app/routes/Day.tsx`

- [ ] **Step 1: Add client methods**

```ts
// add to the `api` object in app/api.ts
moveBlock: (id: string, day: string, slot_index: number) =>
  fetch(`/api/blocks/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...devHeaders },
    body: JSON.stringify({ day, slot_index }),
  }).then(unwrap),
deleteBlock: (id: string) =>
  fetch(`/api/blocks/${id}`, { method: "DELETE", headers: devHeaders }).then(unwrap),
addBlock: (day: string, slot_index: number, title: string) =>
  fetch(`/api/blocks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...devHeaders },
    body: JSON.stringify({ day, slot_index, title }),
  }).then(unwrap),
```

- [ ] **Step 2: Add a cancel control to each block (minimal human edit for v0)**

```tsx
// update Calendar.tsx signature and the block render to accept onCancel
// function Calendar({ config, blocks, onCancel }: { config: DayConfigRow; blocks: BlockRow[]; onCancel?: (id: string) => void })
// inside the block <div>, after the title/badge:
{onCancel && (
  <button
    aria-label="cancel block"
    className="ml-2 text-xs text-zinc-400 hover:text-red-500"
    onClick={() => onCancel(block.id)}
  >×</button>
)}
```

```tsx
// in Day.tsx, pass the handler:
// <Calendar config={day.config} blocks={day.blocks} onCancel={async (id) => { await api.deleteBlock(id); refresh(); }} />
```

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`. Add a task, confirm agent blocks appear, click **×** on a block, confirm it disappears and the change persists on reload. Report the observed behavior.

- [ ] **Step 4: Commit**

```bash
git add app/api.ts app/components/Calendar.tsx app/routes/Day.tsx
git commit -m "feat: cancel (and move/add) human block controls in the UI"
```

---

## Final verification

- [ ] **Run the full suite**

Run: `npx vitest run`
Expected: every deterministic test passes; the live-AI test is skipped. Report the count explicitly (e.g. "N passing, 0 failing, 1 skipped").

- [ ] **Typecheck**

Run: `npm run typecheck` (or `npx tsc --noEmit` / the template's typegen + tsc)
Expected: no errors.

- [ ] **Live smoke (once, manually)** — `npx wrangler dev`, create a multi-step task, confirm: decomposition into ≤2-block subtasks, auto-placed agent blocks with a confidence banner, a human cancel that the agent never undoes.

- [ ] **Open the PR** per the global ship checklist (`/ship`). Do not push to main; branch and PR. Report test results in the PR body.

---

## Spec coverage map

| Spec / design requirement | Task(s) |
|---|---|
| Structured intake → clean task record | B3, B6 |
| Clarify-only-if-ambiguous | C1, C2, C5 |
| Decomposition (> 2 blocks must split) | C1 (schema), C2 (prompt), C3 (parse) |
| Tagging + block estimate | C1–C5 |
| Auto-block + confidence/rationale (Q3/Q4) | C5, D4, D5 |
| 45/15, 8-slot day, blocks-not-minutes | A4, D1, D2 |
| Deterministic scheduling, due-date-then-FIFO (Q7) | D2, D3 |
| Per-person isolation (DO) (§5) | A2, B2, B6 |
| Asymmetric permissions (§3) | E1–E4 |
| Human edits = ground truth | E2, E4 |
| Cloudflare Access auth (Q10) | B4, B6 |
| Single-day calendar view (Q11) | D5 |
| `blocked_by` stub (Phase-2 seam) | B1, B3 |
| 100% Cloudflare | entire stack |

**Out of scope (no task, by design):** feedback pills, dependency resolution, pub/sub, learning loop, loomwiki integration, Google Calendar, meeting/inbox intake.




