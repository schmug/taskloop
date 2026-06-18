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
});
