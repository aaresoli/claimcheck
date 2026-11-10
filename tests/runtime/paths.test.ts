import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runtimeDir, studyDir } from "@/lib/runtime/paths";
import { logActivity, readState, resetState, updateState } from "@/lib/runtime/store";
import { createBlindSession } from "@/lib/eval/blind-store";
import { allStudies, createStudy } from "@/lib/eval/study-store";

/** Existence and mtime of the checkout's own state folders, to prove tests leave them alone. */
function snapshotCheckout() {
  const entries = [".runtime", ".runtime/state.json", ".runtime/audit-key", ".study", ".study/blind"].map((rel) => {
    const p = path.join(process.cwd(), rel);
    return [rel, existsSync(p) ? statSync(p).mtimeMs : null] as const;
  });
  return Object.fromEntries(entries);
}

afterEach(() => vi.unstubAllEnvs());

describe("runtime and study folders", () => {
  it("honor CLAIMCHECK_RUNTIME_DIR / CLAIMCHECK_STUDY_DIR, resolved at call time", () => {
    vi.stubEnv("CLAIMCHECK_RUNTIME_DIR", "some/relative-rt");
    vi.stubEnv("CLAIMCHECK_STUDY_DIR", "/abs/study");
    expect(runtimeDir()).toBe(path.resolve("some/relative-rt"));
    expect(studyDir()).toBe(path.resolve("/abs/study"));
    // An explicit root keeps <root>/.study regardless of the environment.
    expect(studyDir("/some/root")).toBe(path.join("/some/root", ".study"));
  });

  it("fall back to <cwd>/.runtime and <cwd>/.study when the variables are unset or empty", () => {
    vi.stubEnv("CLAIMCHECK_RUNTIME_DIR", "");
    vi.stubEnv("CLAIMCHECK_STUDY_DIR", "  ");
    expect(runtimeDir()).toBe(path.join(process.cwd(), ".runtime"));
    expect(studyDir()).toBe(path.join(process.cwd(), ".study"));
    vi.stubEnv("CLAIMCHECK_RUNTIME_DIR", undefined);
    vi.stubEnv("CLAIMCHECK_STUDY_DIR", undefined);
    expect(runtimeDir()).toBe(path.join(process.cwd(), ".runtime"));
    expect(studyDir()).toBe(path.join(process.cwd(), ".study"));
  });

  it("the test setup gives this file temporary folders outside the checkout", () => {
    for (const dir of [runtimeDir(), studyDir()]) {
      expect(dir.startsWith(path.resolve(tmpdir()) + path.sep)).toBe(true);
      expect(dir.startsWith(process.cwd() + path.sep)).toBe(false);
    }
  });

  it("state-mutating actions write to the configured folders and leave the checkout's .runtime and .study untouched", async () => {
    const before = snapshotCheckout();

    resetState();
    await updateState((state) => logActivity(state, "test", "isolation probe"));
    const blind = await createBlindSession({ itemIds: ["probe-item"] });
    const study = await createStudy("ZZ");

    expect(readState().activity[0]?.message).toBe("isolation probe");
    expect(JSON.parse(readFileSync(path.join(runtimeDir(), "state.json"), "utf8")).activity[0].message).toBe("isolation probe");
    expect(existsSync(path.join(studyDir(), "blind", `${blind.id}.json`))).toBe(true);
    expect(readdirSync(studyDir())).toContain(`${study.id}.json`);
    expect(allStudies().map((s) => s.id)).toEqual([study.id]);

    resetState();
    expect(existsSync(runtimeDir())).toBe(false);
    // Reset demo wipes only the runtime folder; study data survives.
    expect(existsSync(path.join(studyDir(), `${study.id}.json`))).toBe(true);

    expect(snapshotCheckout()).toEqual(before);
  });
});
