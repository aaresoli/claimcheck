import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { staticRegistry } from "@/lib/domain/registry";
import { hasProvenance } from "@/lib/eval/harness";
import { checkEmail } from "@/lib/pipeline";
import { allCorpusItems } from "../helpers";

/** Audit item 7 (provenance): every result shows a source (or an explicit "no source found") and an owner — 100%. */
describe("provenance coverage", () => {
  const runs = [
    ...allCorpusItems().map((x) => ({ label: x.email.id, ...checkEmail(x.email.email, x.email.campaign, staticRegistry) })),
    ...scenarios.map((s) => ({ label: s.id, ...checkEmail(s.draft, s.campaign, staticRegistry) })),
  ];

  it("is 100% across every corpus set and demo scenario", () => {
    const verdicts = runs.flatMap((r) => r.verdicts.map((v) => ({ label: r.label, v })));
    const missing = verdicts.filter(({ v }) => !hasProvenance(v, staticRegistry)).map(({ label, v }) => `${label} ${v.claimId} ${v.reasonCode}`);
    expect(missing).toEqual([]);
    expect(verdicts.length).toBeGreaterThan(400);
  });

  it("a verdict without sources is always an explicit 'no source found' case (no source, or a [NEEDS SOURCE] placeholder), and still names an owner", () => {
    for (const r of runs) {
      for (const v of r.verdicts) {
        if (v.matchedSourceIds.length === 0) expect(["NO_SOURCE", "UNRESOLVED_PLACEHOLDER"], `${r.label} ${v.claimId}`).toContain(v.reasonCode);
        expect(staticRegistry.owners.some((o) => o.id === v.ownerId), `${r.label} ${v.claimId}`).toBe(true);
      }
    }
  });
});
