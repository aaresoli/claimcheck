import { rmSync } from "node:fs";
import { e2eLlmRuntimeDir, e2eRuntimeDir } from "./paths";

/** Start every run from an empty, isolated state folder (see e2e/paths.ts). */
export default function globalSetup() {
  for (const dir of [e2eRuntimeDir, e2eLlmRuntimeDir]) rmSync(dir, { recursive: true, force: true });
}
