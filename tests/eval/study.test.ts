import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCorpus } from "@/lib/eval/corpus";
import { assignStudy, pairedBootstrap, scoreStudyMarks, sourcePacket, studyDifferences, type StudySession } from "@/lib/eval/study";
import { allStudies, createStudy, readStudy, saveStudyBlind, studyToCsv, submitStudy } from "@/lib/eval/study-store";
import { resetState } from "@/lib/runtime/store";
import { staticRegistry } from "@/lib/domain/registry";
import { hostedEvalCommand, hostedKeyMessage } from "@/lib/eval/commands";
import { loadHostedEval } from "@/lib/eval/load";
import { GET as exportStudy } from "@/app/api/study/route";

afterEach(() => vi.restoreAllMocks());
const pool = ["main", "v2", "holdout", "holdout-v2"] as const;

describe("controlled human study", () => {
  it("counterbalances condition order with four distinct emails per condition", () => {
    const items = pool.flatMap((set) => loadCorpus(set).map((item) => ({ set, item })));
    for (const index of [0, 1, 2, 3]) {
      const tasks = assignStudy(index, items);
      expect(tasks).toHaveLength(8);
      expect(new Set(tasks.map((x) => x.emailId)).size).toBe(8);
      expect(tasks.filter((x) => x.condition === "manual")).toHaveLength(4);
      expect(tasks.filter((x) => x.condition === "tool")).toHaveLength(4);
      expect(tasks[0].condition).toBe(index % 2 ? "tool" : "manual");
      expect(tasks.every((x) => items.find((i) => i.item.email.id === x.emailId)?.item.truth.planted.length)).toBe(true);
    }
  });

  it("scores a planted span once and counts unmatched marks as false flags", () => {
    const item = loadCorpus("holdout-v2")[0];
    const planted = item.truth.planted[0].spans[0].text;
    const correct = item.truth.correct[0].text;
    const score = scoreStudyMarks(item.truth, item.email.email, [planted, planted, correct]);
    expect(score.caughtIds).toContain(item.truth.planted[0].id);
    expect(score.falseFlags).toBe(1);
    expect(() => scoreStudyMarks(item.truth, item.email.email, ["not in email"])).toThrow(/not in the email/);
  });

  it("source packet includes spatially relevant records and preserves status/windows", () => {
    const item = loadCorpus("holdout-v2")[0];
    const packet = sourcePacket(item.email.campaign, staticRegistry.sources);
    expect(packet.length).toBeGreaterThan(3);
    expect(packet.every((s) => s.publishWindow && s.status)).toBe(true);
    expect(packet.every((s) => !s.scope.brandIds.length || s.scope.brandIds.includes(item.email.campaign.brandId))).toBe(true);
  });

  it("paired bootstrap returns a hand-computed constant interval and exact paired mean", () => {
    expect(pairedBootstrap([2, 2, 2])).toEqual({ mean: 2, low: 2, high: 2, n: 3 });
    const two = pairedBootstrap([1, 3]);
    expect(two.mean).toBe(2);
    expect(two.low).toBe(1);
    expect(two.high).toBe(3);
  });

  it("pairs participant-level means rather than treating eight emails as independent", () => {
    const assignments = Array.from({ length: 8 }, (_, i) => ({ emailId: `item-${i}`, set: "main" as const, condition: i < 4 ? "manual" as const : "tool" as const, order: i + 1 }));
    const responses = assignments.map((a) => ({ emailId: a.emailId, condition: a.condition, durationMs: a.condition === "manual" ? 120000 : 60000, marks: [], note: "", caughtIds: a.condition === "tool" ? ["m"] : [], plantedTotal: 1, falseFlags: a.condition === "manual" ? 1 : 0, completedAt: "2026-01-01" }));
    const session: StudySession = { id: "test", participantIndex: 0, participantCode: "T", consentAt: "2026-01-01", assignments, responses };
    expect(studyDifferences([session])).toEqual({ timeMinutes: [-1], catchRate: [1], falseFlags: [-1] });
    expect(studyDifferences([{ ...session, responses: responses.slice(0, 7) }])).toEqual({ timeMinutes: [], catchRate: [], falseFlags: [] });
  });

  it("persists study outside Reset demo and exports JSON/CSV with escaped notes", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "cc-study-"));
    for (const set of pool) cpSync(path.join(process.cwd(), "data", "corpus", set), path.join(root, "data", "corpus", set), { recursive: true });
    const session = await createStudy("AB", root);
    const first = session.assignments[0];
    const item = loadCorpus(first.set, root).find((x) => x.email.id === first.emailId)!;
    await submitStudy(session.id, first.emailId, first.condition, 120000, [item.truth.planted[0].spans[0].text], 'Found "issue", check', first.condition === "tool" ? 4 : undefined, root);
    await saveStudyBlind(session.id, { at: "2026-01-01", answers: [{ itemId: first.emailId, truth: "a", guess: "a" }], correct: 1, total: 1 }, root);
    mkdirSync(path.join(root, ".runtime")); writeFileSync(path.join(root, ".runtime", "state.json"), "{}");
    vi.spyOn(process, "cwd").mockReturnValue(root);
    resetState();
    expect(readStudy(session.id, root)?.responses).toHaveLength(1);
    expect(allStudies(root)).toHaveLength(1);
    expect(JSON.parse(readFileSync(path.join(root, ".study", `${session.id}.json`), "utf8")).responses[0].durationMs).toBe(120000);
    const csv = studyToCsv(allStudies(root));
    expect(csv).toContain("durationMs,caught,plantedTotal,falseFlags");
    expect(csv).toContain('"Found ""issue"", check"');
    expect(csv).toContain("blindCorrect,blindTotal");
    const csvResponse = await exportStudy(new Request("http://localhost/api/study?format=csv"));
    expect(csvResponse.headers.get("Content-Type")).toContain("text/csv");
    expect(await csvResponse.text()).toContain(session.id);
    const jsonResponse = await exportStudy(new Request("http://localhost/api/study?format=json"));
    expect((await jsonResponse.json()).sessions[0].id).toBe(session.id);
    expect(readStudy(session.id, root)?.blind?.correct).toBe(1);
  });
});

describe("hosted evaluation and Holdout D loader", () => {
  it("gives the exact no-key command and loads hosted results only when present", () => {
    expect(hostedKeyMessage(undefined, hostedEvalCommand)).toContain(hostedEvalCommand);
    expect(hostedKeyMessage("abc", hostedEvalCommand)).toBeNull();
    const root = mkdtempSync(path.join(tmpdir(), "cc-llm-"));
    expect(loadHostedEval(root)).toBeNull();
    mkdirSync(path.join(root, "eval-results"));
    writeFileSync(path.join(root, "eval-results", "latest-llm.json"), JSON.stringify({ mode: "llm", model: "test-model", generatedAt: "2026-01-01" }));
    expect(loadHostedEval(root)?.model).toBe("test-model");
  });

  it("loads a temporary HD fixture without committing a Holdout D set", () => {
    const root = mkdtempSync(path.join(tmpdir(), "cc-hd-"));
    const source = path.join(process.cwd(), "data", "corpus", "holdout-v2");
    const dest = path.join(root, "data", "corpus", "holdout-d");
    mkdirSync(path.join(dest, "emails"), { recursive: true }); mkdirSync(path.join(dest, "truth"));
    for (const folder of ["emails", "truth"]) {
      const original = readFileSync(path.join(source, folder, "HV-01.json"), "utf8").replaceAll("HV-01", "HD-01");
      writeFileSync(path.join(dest, folder, "HD-01.json"), original);
    }
    expect(loadCorpus("holdout-d", root)[0].email.id).toBe("HD-01");
  });
});
