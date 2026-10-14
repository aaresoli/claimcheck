import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadCorpus } from "@/lib/eval/corpus";

/**
 * Anti-overfitting guard (BUILD_BRIEF §2): the extractor and verifier must be generic.
 * No code under /lib may reference test-corpus email IDs or quote long test-email strings verbatim.
 */
function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : /\.(ts|tsx|js|json)$/.test(name) ? [p] : [];
  });
}

const libFiles = filesUnder(path.join(process.cwd(), "lib")).map((f) => ({ f, text: readFileSync(f, "utf8") }));
const corpus = [...loadCorpus("main"), ...loadCorpus("holdout"), ...loadCorpus("holdout-b"), ...loadCorpus("holdout-c")];

describe("anti-overfitting", () => {
  it("found the corpus and the lib sources", () => {
    expect(corpus.length).toBeGreaterThanOrEqual(30);
    expect(libFiles.length).toBeGreaterThan(5);
  });

  it("no /lib file mentions a corpus email ID", () => {
    for (const { email } of corpus) {
      for (const { f, text } of libFiles) expect(text.includes(email.id), `${email.id} in ${f}`).toBe(false);
    }
  });

  it("no /lib file quotes a long test-email string (subjects, preheaders, planted spans ≥ 14 chars)", () => {
    const needles = new Set<string>();
    for (const { email, truth } of corpus) {
      needles.add(email.email.subject);
      needles.add(email.email.preheader);
      for (const m of truth.planted) for (const s of m.spans) if (s.text.length >= 14) needles.add(s.text);
    }
    for (const n of needles) {
      for (const { f, text } of libFiles) expect(text.toLowerCase().includes(n.toLowerCase()), `"${n}" in ${f}`).toBe(false);
    }
  });
});
