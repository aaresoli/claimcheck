import path from "node:path";

/**
 * Where ClaimCheck keeps local, gitignored state. Resolved at call time so a test (or a second app instance) can point
 * these at other folders through the environment:
 * - CLAIMCHECK_RUNTIME_DIR: demo state (state.json, audit-key, eval-latest.json). Default <cwd>/.runtime.
 * - CLAIMCHECK_STUDY_DIR: human-study sessions (and blind/ sessions). Default <cwd>/.study.
 */

function fromEnv(name: string): string | null {
  const value = process.env[name];
  return value && value.trim().length > 0 ? path.resolve(value) : null;
}

export function runtimeDir(): string {
  return fromEnv("CLAIMCHECK_RUNTIME_DIR") ?? path.join(process.cwd(), ".runtime");
}

/** With an explicit root (tests, loaders with a temp root) the study folder is <root>/.study; the env does not apply. */
export function studyDir(root?: string): string {
  if (root !== undefined) return path.join(root, ".study");
  return fromEnv("CLAIMCHECK_STUDY_DIR") ?? path.join(process.cwd(), ".study");
}
