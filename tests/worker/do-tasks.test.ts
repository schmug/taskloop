import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";

function stub(name: string) {
  return env.TASK_AGENT.get(env.TASK_AGENT.idFromName(name));
}

describe("TaskAgentDO createTask/getBacklog", () => {
  it("persists a captured task and lists it in the backlog", async () => {
    const s = stub("user-create");
    const task = await s.createTask({ title: "Write Q3 board update", priority: "high", due_date: null });
    expect(task.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(task.status).toBe("captured");
    expect(task.title).toBe("Write Q3 board update");

    const backlog = await s.getBacklog();
    expect(backlog.map((t) => t.id)).toContain(task.id);
  });

  it("rejects an empty title", async () => {
    const s = stub("user-bad");
    await expect(s.createTask({ title: "" } as any)).rejects.toThrow();
  });
});
