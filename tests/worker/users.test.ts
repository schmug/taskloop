import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { resolveUser } from "../../workers/users";

describe("resolveUser", () => {
  it("JIT-provisions on first sight and is idempotent by email", async () => {
    const a = await resolveUser(env as any, "carl@x.com");
    const b = await resolveUser(env as any, "carl@x.com");
    expect(a.id).toBe(b.id);
    expect(a.email).toBe("carl@x.com");
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
