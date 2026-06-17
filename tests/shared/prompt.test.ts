import { describe, it, expect } from "vitest";
import { buildMessages } from "../../workers/agent/prompt";

describe("buildMessages", () => {
  it("includes the task, the 2-block rule, and a JSON-only instruction", () => {
    const msgs = buildMessages({ title: "Plan the offsite", priority: "normal", due_date: null }, []);
    const system = msgs.find((m) => m.role === "system")!.content;
    const user = msgs.find((m) => m.role === "user")!.content;
    expect(system).toMatch(/more than 2 blocks/i);
    expect(system).toMatch(/json/i);
    expect(user).toContain("Plan the offsite");
  });
  it("appends prior clarification answers when present", () => {
    const msgs = buildMessages({ title: "X", priority: "low", due_date: null }, ["Audience: execs"]);
    const user = msgs.find((m) => m.role === "user")!.content;
    expect(user).toContain("Audience: execs");
  });
});
