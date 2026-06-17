import { describe, it, expect } from "vitest";
import { resolveEmail } from "../../workers/auth";

const baseEnv = {
  ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com",
  ACCESS_AUD: "aud-123",
} as any;

describe("resolveEmail", () => {
  it("uses the dev header when local dev auth is enabled", async () => {
    const env = { ...baseEnv, ALLOW_LOCAL_DEV_AUTH: "true" };
    const req = new Request("http://localhost/api/me", { headers: { "X-Dev-Email": "dev@x.com" } });
    expect(await resolveEmail(req, env)).toBe("dev@x.com");
  });

  it("ignores the dev header when local dev auth is disabled", async () => {
    const env = { ...baseEnv, ALLOW_LOCAL_DEV_AUTH: "false" };
    const req = new Request("http://localhost/api/me", { headers: { "X-Dev-Email": "dev@x.com" } });
    await expect(resolveEmail(req, env)).rejects.toThrow(/unauthorized/i);
  });

  it("rejects when no Access assertion is present in prod mode", async () => {
    const req = new Request("http://localhost/api/me");
    await expect(resolveEmail(req, baseEnv)).rejects.toThrow(/unauthorized/i);
  });
});
