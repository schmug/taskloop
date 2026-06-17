import { defineConfig } from "vitest/config";

// Two projects: `worker` runs inside workerd (DO/D1/AI + pure-unit), `app` runs
// under jsdom for React components. Each project that needs the Workers runtime
// must be wired with `defineWorkersProject` in its own file — wrapping only the
// top-level config does not propagate the pool into nested projects.
export default defineConfig({
  test: {
    projects: ["./vitest.workers.config.ts", "./vitest.app.config.ts"],
  },
});
