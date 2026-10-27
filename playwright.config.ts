import { defineConfig, devices } from "@playwright/test";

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
  use: { baseURL: "http://localhost:3210", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
  webServer: {
    command: "npx next start -p 3210",
    url: "http://localhost:3210",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
