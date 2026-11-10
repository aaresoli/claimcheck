import { rmSync } from "node:fs";
import { e2eRuntimeDir, e2eStudyDir } from "./paths";

/** Start every run from empty, isolated state folders (see e2e/paths.ts). */
export default function globalSetup() {
  rmSync(e2eRuntimeDir, { recursive: true, force: true });
  rmSync(e2eStudyDir, { recursive: true, force: true });
}
