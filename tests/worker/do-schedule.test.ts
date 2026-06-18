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
