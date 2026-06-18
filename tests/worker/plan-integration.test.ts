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
