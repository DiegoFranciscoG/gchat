import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/node.ts", "src/worker.ts", "src/cli.ts"],
      reporter: ["text-summary", "text"],
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
    },
  },
});
