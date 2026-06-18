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
