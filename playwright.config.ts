import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.CLAIMCHECK_E2E_PORT ?? 3210);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("CLAIMCHECK_E2E_PORT must be a valid TCP port");
}
const baseURL = `http://localhost:${port}`;

/**
 * Smoke test of the main demo flow. Run with `npm run test:e2e` (builds first). Timeouts allow for LLM mode, where a
 * check takes several seconds and the first call after idle also loads the local model.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 45_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
  webServer: {
    command: `npx next start -p ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
