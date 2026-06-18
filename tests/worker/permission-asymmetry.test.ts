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
