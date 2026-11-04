import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    // Stateful server-action suites share /.runtime; run files sequentially so their reset hooks cannot erase each other's checks.
    fileParallelism: false,
    // A fixed key also keeps audit signatures stable across isolated test workers.
    env: { CLAIMCHECK_AUDIT_KEY: "vitest-audit-key" },
    include: ["tests/**/*.test.ts", "lib/**/*.test.ts"],
    environment: "node",
  },
});
