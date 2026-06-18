import { describe, it, expect } from "vitest";
import worker from "../../workers/app";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";

const RUN_AI = (env as any).RUN_AI_TESTS === "true";

async function call(path: string, init: RequestInit = {}, envOverride: Record<string, unknown> = {}) {
  const req = new Request(`http://localhost${path}`, {
    ...init,
    headers: { "X-Dev-Email": "router@x.com", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, { ...(env as any), ...envOverride }, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

describe("tasks routes", () => {
  // The happy-path POST /api/tasks runs planTask (live Workers AI inside the DO,
  // which cannot be mocked from the route's env), so it is opt-in like the other
  // live-AI tests. The deterministic cases cover validation and auth.
  it.skipIf(!RUN_AI)("creates + plans a task, returning task and plan in the envelope", async () => {
    const res = await call("/api/tasks", { method: "POST", body: JSON.stringify({ title: "Draft launch email" }) });
    expect(res.status).toBe(200);
    const body = await res.json<any>();
    expect(body.ok).toBe(true);
    expect(body.data.task.title).toBe("Draft launch email");
    expect(body.data.plan).toBeDefined();
  });

  it("rejects invalid intake with 400 bad_input", async () => {
    const res = await call("/api/tasks", { method: "POST", body: JSON.stringify({ title: "" }) });
    expect(res.status).toBe(400);
    const body = await res.json<any>();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("bad_input");
  });

  it("returns 401 when unauthenticated", async () => {
    const res = await call("/api/tasks", { method: "GET" }, { ALLOW_LOCAL_DEV_AUTH: "false" });
    expect(res.status).toBe(401);
  });
});
