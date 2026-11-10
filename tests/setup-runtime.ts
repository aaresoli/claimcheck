import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

/**
 * Runs before each test file's imports: gives the file its own temporary runtime and study folders, so tests never read,
 * wipe or write the checkout's /.runtime (demo state, audit key) or /.study (human-study data), and files can run in
 * parallel without sharing state. The folders are removed when the file finishes.
 */
const base = mkdtempSync(path.join(tmpdir(), "claimcheck-vitest-"));
process.env.CLAIMCHECK_RUNTIME_DIR = path.join(base, "runtime");
process.env.CLAIMCHECK_STUDY_DIR = path.join(base, "study");

afterAll(() => {
  rmSync(base, { recursive: true, force: true });
});
