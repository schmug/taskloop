import { describe, it, expect } from "vitest";
import worker from "../../workers/app";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";

async function call(path: string, init: RequestInit = {}) {
  const req = new Request(`http://localhost${path}`, {
    ...init,
    headers: { "X-Dev-Email": "day@x.com", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const ctx = createExecutionContext();
  const res = await worker.fetch(req, env as any, ctx);
  await waitOnExecutionContext(ctx);
  return res.json<any>();
}

describe("day route", () => {
  it("GET /api/day returns config, blocks, and backlog", async () => {
    const body = await call("/api/day?date=2026-06-17");
    expect(body.ok).toBe(true);
    expect(body.data.config.slots).toBe(8);
    expect(Array.isArray(body.data.blocks)).toBe(true);
    expect(Array.isArray(body.data.backlog)).toBe(true);
  });
});
