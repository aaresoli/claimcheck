import { defineConfig, devices } from "@playwright/test";
import { e2eFakeModelPort, e2eLlmBaseURL, e2eLlmPort, e2eLlmRuntimeDir, e2ePort as port, e2eRuntimeDir } from "./e2e/paths";

// The app under test and the specs (which reset state between tests) share an isolated folder, never /.runtime.
process.env.CLAIMCHECK_RUNTIME_DIR = e2eRuntimeDir;
const baseURL = `http://localhost:${port}`;

/**
 * Smoke test of the main demo flow. Run with `npm run test:e2e` (builds first). Timeouts allow for LLM mode, where a
 * check takes several seconds and the first call after idle also loads the local model.
 */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 180_000,
  expect: { timeout: 45_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  // Recording a trace of every test took a fifth to a quarter of the suite's processor time, nearly all of it for tests that pass. A
  // failed test now runs once more with the trace on, and a test that passes only the second time still fails the run.
  retries: 1,
  failOnFlakyTests: true,
  use: { baseURL, trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
  webServer: [
    {
      command: `npx next start -p ${port}`,
      url: baseURL,
      reuseExistingServer: false,
      env: { CLAIMCHECK_RUNTIME_DIR: e2eRuntimeDir },
      timeout: 60_000,
    },
    // The same build with the vLLM provider on, answered by a fake model server (e2e/second-reader.spec.ts).
    {
      command: `npx tsx e2e/fake-vllm.ts ${e2eFakeModelPort}`,
      url: `http://127.0.0.1:${e2eFakeModelPort}/v1/models`,
      reuseExistingServer: false,
      env: { CLAIMCHECK_VLLM_API_KEY: "e2e-key" },
      timeout: 60_000,
    },
    {
      command: `npx next start -p ${e2eLlmPort}`,
      url: e2eLlmBaseURL,
      reuseExistingServer: false,
      env: {
        CLAIMCHECK_RUNTIME_DIR: e2eLlmRuntimeDir,
        CLAIMCHECK_LLM: "vllm",
        CLAIMCHECK_VLLM_URL: `http://127.0.0.1:${e2eFakeModelPort}/v1`,
        CLAIMCHECK_VLLM_API_KEY: "e2e-key",
        CLAIMCHECK_SECOND_READER: "",
        CLAIMCHECK_LINK_MODEL: "",
      },
      timeout: 60_000,
    },
  ],
});
