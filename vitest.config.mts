import { totalmem } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Vitest starts one worker per processor thread less one, about 200 MB each. On a 16 GB laptop that already runs a browser
 * and an agent, that is most of the free memory. CI and larger machines keep the default; --maxWorkers overrides both.
 */
const smallMachine = !process.env.CI && totalmem() < 24 * 1024 ** 3;

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    // Each test file gets its own temporary runtime folder (CLAIMCHECK_RUNTIME_DIR), so
    // tests never touch the checkout's /.runtime and files can run in parallel.
    setupFiles: ["tests/setup-runtime.ts"],
    // A fixed key also keeps audit signatures stable across isolated test workers.
    env: { CLAIMCHECK_AUDIT_KEY: "vitest-audit-key" },
    include: ["tests/**/*.test.ts", "lib/**/*.test.ts"],
    environment: "node",
    ...(smallMachine && { maxWorkers: 3 }),
    // Several corpus-wide tests take a few seconds alone and time out at the 5 s default when the machine is busy.
    testTimeout: 20_000,
  },
});
