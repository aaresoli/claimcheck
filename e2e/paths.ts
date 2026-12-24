import { tmpdir } from "node:os";
import path from "node:path";

/**
 * The folder the e2e app instance keeps its state in, so Playwright never touches the checkout's /.runtime (demo state,
 * audit key). Deterministic per port, because playwright.config.ts is evaluated in the runner and again in each worker.
 * The specs wipe this folder between tests, so it is always this temporary one: a CLAIMCHECK_RUNTIME_DIR already set in
 * the shell is deliberately ignored.
 */
export const e2ePort = Number(process.env.CLAIMCHECK_E2E_PORT ?? 3210);
if (!Number.isInteger(e2ePort) || e2ePort < 1 || e2ePort > 65535) {
  throw new Error("CLAIMCHECK_E2E_PORT must be a valid TCP port");
}

const base = path.join(tmpdir(), `claimcheck-e2e-${e2ePort}`);

export const e2eRuntimeDir = path.join(base, "runtime");

/**
 * A second app instance with the vLLM provider switched on, answered by the fake server in e2e/fake-vllm.ts (no model, no
 * GPU), for the second reader's screens. It has its own state folder.
 */
export const e2eLlmPort = e2ePort + 1;
export const e2eFakeModelPort = e2ePort + 2;
export const e2eLlmBaseURL = `http://localhost:${e2eLlmPort}`;
export const e2eLlmRuntimeDir = path.join(base, "runtime-llm");
