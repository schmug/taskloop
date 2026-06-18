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
