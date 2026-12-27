import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  // Each test file starts its own embedded database: on a small or busy machine that takes
  // longer than the default limits (5 s per test, 10 s per set-up), which fails tests that are right.
  test: { include: ["tests/**/*.test.ts"], pool: "forks", testTimeout: 30_000, hookTimeout: 60_000 },
});
