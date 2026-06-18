import path from "node:path";
import { defineWorkersProject, readD1Migrations } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersProject(async () => {
  // Read the D1 user-directory migrations so a setup file can apply them to the
  // local test database (the worker pool injects them via TEST_MIGRATIONS).
  const migrations = await readD1Migrations(path.join(__dirname, "migrations/d1"));

  return {
    test: {
      name: "worker",
      include: ["tests/shared/**/*.test.ts", "tests/worker/**/*.test.ts"],
      setupFiles: ["./tests/worker/apply-migrations.ts"],
      poolOptions: {
        workers: {
          // Per-test isolated storage cannot pop DO-SQLite's `.sqlite-shm` WAL
          // file (a known vitest-pool-workers issue). Our tests isolate by using
          // a unique DO name per case, so we disable isolated storage instead.
          isolatedStorage: false,
          // With shared (non-isolated) storage, run every worker-project file in
          // one runtime so D1 migration application and storage access serialize
          // (parallel workers would race the shared d1_migrations table).
          singleWorker: true,
          wrangler: { configPath: "./wrangler.jsonc" },
          miniflare: {
            bindings: { TEST_MIGRATIONS: migrations },
          },
        },
      },
    },
  };
});
