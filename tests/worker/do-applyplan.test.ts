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
