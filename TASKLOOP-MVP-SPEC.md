# TaskLoop — MVP Build Spec

> **Working codename:** TaskLoop (final name TBD — see Open Decisions Q0)
> **Audience:** Claude Code
> **Owner:** Cory
> **Status:** Proof of concept. Build for a small handful of real coworkers, not a SaaS launch.

---

## 0. Instructions for Claude Code (read first)

This is a proof-of-concept build. **Before you write significant code, run `AskUserQuestions` to resolve the Open Decisions in Section 8.** Batch them — Cory prefers structured question batches over drip-fed questions. Each decision below ships with a recommended default; present the default as the pre-selected option so Cory can confirm-or-override fast.

Working rules:
- Ship complete, drop-in increments, not partial drafts.
- Honest, direct assessment over enthusiasm. Flag risk early.
- Keep MVP scope tight (Section 6). Everything in Section 7 is explicitly **out** of phase one.
- Maintain a `CLAUDE.md` in the repo as you go.

---

## 1. Problem statement

Knowledge workers spend cognitive energy on the *meta-work* of task hygiene — decomposing work, tagging, estimating, and playing calendar Tetris — instead of doing the work. Coworkers are drowning: they don't track tasks, don't prioritize, and don't block time.

In AI coding, the workflow has moved from copy-paste-from-chat to agents that are in the loop, connected to the tools where the work lives. **TaskLoop applies that same shrinking-the-loop move to task and project management.** The human supplies work units; the agent fleshes them out, organizes them, and blocks the calendar — staying connected to the real calendar and task store rather than producing one-shot suggestions in isolation.

Conceptual basis: Google's **Capture → Organize → Reflect → Engage**. TaskLoop pushes the Organize and (calendar) Engage steps onto the agent, leaving the human to capture and to execute.

---

## 2. Core loop

```
Human captures a work unit (structured intake)
        │
        ▼
Agent reviews → asks clarifying questions ONLY if genuinely ambiguous
        │
        ▼
Agent decomposes into atomic tasks (if needed) → tags → organizes
        │
        ▼
Agent reaches a confidence threshold → blocks the calendar
        │
        ▼
Human executes during the block (or edits the calendar — see §3)
        │
        ▼
Human edits feed back as trusted signal (structured pills — see §4)
```

The agent only acts where it has skill/context. Where it doesn't, it routes to clarifying questions, light research, or atomic-subtask decomposition instead of guessing. "Confidence" here means the agent's certainty in the decision it's about to take (e.g. an estimate or a decomposition), not a vibe — see Open Decision Q3 for how it's surfaced.

---

## 3. Permissions model (asymmetric, deliberate)

- **Agent:** can **create** and **read** calendar events. **Cannot edit or delete** them.
- **Human:** can do anything to the calendar — cancel, reflow, resize, move.
- **Human input is trusted ground truth.** When the human edits the calendar, the agent reads that edit as a correction signal, not as something to undo.

This collapses the trust problem: the agent never overwrites a human decision, and human edits become the primary feedback channel.

---

## 4. Structured feedback on edits

When a human edits an agent-created block, capture *why* with **predefined pills** (no freeform in MVP — freeform reintroduces the unstructured-input problem and forces the agent to normalize natural language).

Candidate pill set (confirm in Q6):
- Finished faster than estimated
- Took longer than estimated
- Lower complexity than estimated
- Higher complexity than estimated
- Deprioritized
- Accelerated / pulled forward
- Dependency resolved early
- Blocked by external factor
- Interrupted / had to compress
- Wrong time of day for this work

The pill, plus a diff of the event (title, original block count, new duration, what moved, whether it cascaded) plus the task's existing properties (type, tags, dependencies) is enough signal for later calibration. **Note:** the *learning loop that consumes this signal is Phase 2.* MVP only needs to **collect** the pill + diff cleanly.

---

## 5. Multiplayer model (async, no cross-agent coupling)

Each person runs their **own single-player instance** — their own agent, learning their own patterns, blocking their own calendar. Multiplayer is achieved through lightweight shared state, not real-time coordination (think No Man's Sky echoes / Death Stranding shared structures, not synchronous co-op — avoids collisions, concurrency, race conditions).

- Dependencies are **metadata on a task**, e.g. `blocked_by: Susan`.
- John's agent does **not** introspect Susan's agent/calendar/tasks. It only knows the blocker is a discrete entity that gates scheduling.
- A blocked task is not scheduled until the blocker clears.

**Blocker clearing in MVP:** manual "clear blocker" action (recommended) — see Q9. The event-bus / pub-sub version (John completes → broker → Susan's agent schedules the freed work) is **Phase 2**.

---

## 6. Time model (locked for MVP)

- **8-hour working day.**
- **45-minute focus blocks** + **15-minute breaks** between them (~8 blocks/day).
- Tasks are estimated in **blocks, not minutes** ("how many blocks?" — quantized, no minute-level hallucination).
- A task needing more than one block gets consecutive blocks.
- A task estimated above the decomposition threshold (default: **> 2 blocks**, confirm Q5) **must be decomposed** rather than scheduled as a long session. Most knowledge work fits in one focused block or is actually several separable things.

---

## 7. Locked tech constraints (from Cory)

- **Cloudflare native** — whole loop runs on Cloudflare.
- **Workers AI** for inference (no per-token external API for the PoC).
- **Calendar lives in Cloudflare** — native/mock calendar UI + storage, no Google Calendar integration in phase one.
- **Tasks live in Cloudflare.**
- Proof of concept — bias to the simplest thing that proves the loop.

Suggested mapping (confirm specifics in Section 8):
- **Workers** — app + agent orchestration.
- **D1** — tasks, blocks, dependencies, feedback events.
- **Durable Objects** — one per person, holds that person's agent state/instance (also the natural home for the Phase-2 pub-sub).
- **KV / R2** — config / blobs as needed.
- **Workers AI** — clarifying questions, decomposition, tagging.
- **Frontend** — modern, clean UI (a key reason for going Cloudflare over a clunky Google-native stack); mock calendar view rendering 45-min blocks.

---

## 8. MVP scope

**In (phase one):**
- Structured intake (form or voice) → clean, quantitative task input.
- Agent loop: clarifying questions (only if ambiguous) → decomposition → tagging → block-count estimate → calendar block.
- Mock calendar UI with 45/15 blocks across an 8-hr day.
- Asymmetric permissions (agent create/read; human full control).
- Structured feedback pills + event diff capture on edit.
- Per-person single-player instances.
- Dependency metadata (`blocked_by: <person>`) with manual blocker clearing.

**Out (Phase 2+):**
- Real Google Calendar integration.
- Pub/sub event bus for automatic blocker clearing.
- The learning/calibration loop that consumes feedback to refine estimates & decomposition.
- loomwiki integration (TaskLoop as an interface on the knowledge layer).
- Meeting recording + diarization → task extraction.
- agentic-inbox style signal routing (email/Slack/tickets → task intake).
- Cross-agent coordination of any kind.

The agent is **stateless** — it takes structured input, reasons, and produces blocks. It doesn't care where input came from, which is what makes loomwiki, meeting transcripts, and inbox routing pluggable later without rearchitecting.

---

## 9. Open Decisions — run these via `AskUserQuestions`

Batch these. Defaults are recommendations; present them pre-selected.

- **Q0 — Project name.** Working name is "TaskLoop." Options: `TaskLoop` / `keep working name for now` / `Cory provides`. *Default: keep working name for now.*
- **Q1 — Workers AI model.** Which model for the agent reasoning? Options: smallest viable (fast/cheap) / mid-tier instruct model / largest available on Workers AI. *Default: mid-tier instruct model, revisit if decomposition quality is weak.*
- **Q2 — Single user or multi-user in the PoC?** Options: build single-person first, add the `blocked_by` metadata layer but don't require a second user / wire up 2+ users from the start. *Default: single-person core first, dependency metadata stubbed in.*
- **Q3 — Confidence surfacing.** How does "high enough confidence to block" work? Options: agent auto-blocks above an internal threshold silently / agent auto-blocks but shows a confidence indicator + what it decided / human signs off on every block for now. *Default: auto-block + visible confidence indicator and a one-line "what I decided / why" note.*
- **Q4 — Cold start.** Day one the agent has no pattern data. Options: human review on every block, phase out later / auto-block from day one and learn from edits / ask extra clarifying questions early, fewer over time. *Default: auto-block from day one, learn from edits (matches the trusted-human-edit model).*
- **Q5 — Decomposition threshold.** Force a split above how many blocks? Options: > 1 block / > 2 blocks / > 3 blocks. *Default: > 2 blocks.*
- **Q6 — Feedback pill set.** Confirm/trim the list in §4. Options: use as-is / trim to ~5 core pills / Cory edits the list. *Default: use as-is for now.*
- **Q7 — Prioritization when tasks > available blocks.** Options: simple FIFO / due-date-then-FIFO / agent ranks by urgency+effort+dependencies. *Default: due-date-then-FIFO for MVP (keep it dumb and predictable).*
- **Q8 — Intake schema.** Minimum fields. Proposed: outcome/title, estimated blocks, blocked_by (person or task), hard constraints (must-happen-by / fixed time), priority/due date. Options: use proposed schema / add fields / minimize further. *Default: use proposed schema.*
- **Q9 — Blocker clearing mechanism in MVP.** Options: manual "clear blocker" button / agent polls for blocker completion / skip dependencies entirely for v0. *Default: manual "clear blocker" button.*
- **Q10 — Auth / access.** How do the handful of coworkers sign in? Options: Cloudflare Access (Zero Trust) / simple shared link + name pick / email magic link. *Default: Cloudflare Access.*
- **Q11 — Calendar view scope.** Options: single-day view only / current week / configurable working hours per person. *Default: single-day view for v0, week view fast-follow.*

---

## 10. Suggested build order (Cory is in a rush)

1. **Structured intake** — form/voice → clean task record in D1. Validate the questions are actually useful.
2. **Agent loop** — Workers AI call: clarifying questions → decomposition → tagging → block-count estimate.
3. **Mock calendar + blocking** — render 45/15 blocks, agent writes blocks (create/read only).
4. **Feedback pills + edit diff capture** — on human edit, capture pill + diff (store only; no consumer yet).

Stop after step 4 for the PoC. Do **not** start the learning loop, pub/sub, or any Phase-2 item until the core loop is proven with real coworkers.

---

## 11. Known blind spots (carry these, don't solve them now)

- **Adoption friction** — coworkers are chaotic today; asking them to fill structured intake and trust agent calendar-blocking is real behavior change. The UI must earn trust fast.
- **Cold start** — early decomposition/estimates will be rough; one bad block can break trust before the agent learns.
- **Broken dependencies** — when an upstream task slips and downstream work gets bumped, ownership of rescheduling and notification is undefined (Phase 2, but keep it visible).
- **Prioritization** — deliberately kept dumb for MVP (Q7); revisit once real volume shows up.
