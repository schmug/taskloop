import { applyD1Migrations, env } from "cloudflare:test";

// Apply the D1 user-directory migrations to the local test database once per
// test worker. TEST_MIGRATIONS is injected by vitest.config.ts.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
