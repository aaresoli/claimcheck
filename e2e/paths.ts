import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Folders the e2e app instance keeps its state in, so Playwright never touches the checkout's /.runtime (demo state,
 * audit key) or /.study (human-study data). Deterministic per port, because playwright.config.ts is evaluated in the
 * runner and again in each worker. The specs wipe these folders between tests, so they are always these temporary
 * ones: a CLAIMCHECK_RUNTIME_DIR / CLAIMCHECK_STUDY_DIR already set in the shell is deliberately ignored.
 */
export const e2ePort = Number(process.env.CLAIMCHECK_E2E_PORT ?? 3210);
if (!Number.isInteger(e2ePort) || e2ePort < 1 || e2ePort > 65535) {
  throw new Error("CLAIMCHECK_E2E_PORT must be a valid TCP port");
}

const base = path.join(tmpdir(), `claimcheck-e2e-${e2ePort}`);

export const e2eRuntimeDir = path.join(base, "runtime");
export const e2eStudyDir = path.join(base, "study");
