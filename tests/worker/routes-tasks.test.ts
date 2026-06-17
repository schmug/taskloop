import { describe, it, expect } from "vitest";
import worker from "../../workers/app";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";

async function call(path: string, init: RequestInit = {}) {
  const req = new Request(`http://localhost${path}`, {
    ...init,
    headers: { "X-Dev-Email": "router@x.com", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, env as any, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

describe("tasks routes", () => {
  it("creates a task and returns it in the ApiResult envelope", async () => {
    const res = await call("/api/tasks", { method: "POST", body: JSON.stringify({ title: "Draft launch email" }) });
    expect(res.status).toBe(200);
    const body = await res.json<any>();
    expect(body.ok).toBe(true);
    expect(body.data.title).toBe("Draft launch email");
    expect(body.data.status).toBe("captured");
  });

  it("returns 401 when unauthenticated", async () => {
    const req = new Request("http://localhost/api/tasks", { method: "GET" });
    const ctx = createExecutionContext();
    const res = await worker.fetch(req, { ...(env as any), ALLOW_LOCAL_DEV_AUTH: "false" }, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(401);
  });
});
