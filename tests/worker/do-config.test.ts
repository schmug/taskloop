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
