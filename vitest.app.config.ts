import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "app",
    include: ["tests/app/**/*.test.tsx"],
    environment: "jsdom",
    setupFiles: ["./tests/app/setup.ts"],
  },
});
