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
