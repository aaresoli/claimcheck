import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    // A fixed audit key: test files run in parallel and some reset /.runtime (where a generated key would live).
    env: { CLAIMCHECK_AUDIT_KEY: "vitest-audit-key" },
    include: ["tests/**/*.test.ts", "lib/**/*.test.ts"],
    environment: "node",
  },
});
