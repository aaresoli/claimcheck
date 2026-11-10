import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCorpus } from "@/lib/eval/corpus";
import {
  assignStudy,
  pairedBootstrap,
  scoreStudyMarks,
  sourcePacket,
  studyDifferences,
  validateStudyMark,
  type StudyMark,
  type StudySession,
} from "@/lib/eval/study";
import {
  allStudies,
  createStudy,
  isCurrentStudyToolTask,
  openStudyTask,
  readStudy,
  recordStudyCheck,
  runStudyCheck,
  saveStudyBlind,
  studyToCsv,
  submitStudy,
} from "@/lib/eval/study-store";
import { resetState } from "@/lib/runtime/store";
import { campaignKey, textHash } from "@/lib/review/hash";
import { staticRegistry } from "@/lib/domain/registry";
import { hostedEvalCommand, hostedKeyMessage } from "@/lib/eval/commands";
import { loadHostedEval } from "@/lib/eval/load";
import { GET as exportStudy } from "@/app/api/study/route";
import { startStudyAction, submitStudyAction } from "@/app/actions/study";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const pool = ["main", "v2", "holdout", "holdout-v2"] as const;

describe("controlled human study", () => {
  it("proves counterbalanced block balance, stratification and determinism over a block of 4", () => {
    const items = pool.flatMap((set) => loadCorpus(set).map((item) => ({ set, item })));

    // Deterministic check
    const runA = assignStudy(0, items);
    const runB = assignStudy(0, items);
    expect(runA).toEqual(runB);

    const blockAssignments = [0, 1, 2, 3].map((idx) => assignStudy(idx, items));

    // Alternating order across participants in block
    expect(blockAssignments[0][0].condition).toBe("manual");
    expect(blockAssignments[1][0].condition).toBe("tool");
    expect(blockAssignments[2][0].condition).toBe("manual");
    expect(blockAssignments[3][0].condition).toBe("tool");

    // All participants in the block receive the same drawn set of 8 emails
    const drawnIds = new Set(blockAssignments[0].map((t) => t.emailId));
    expect(drawnIds.size).toBe(8);
    for (let p = 1; p < 4; p++) {
      expect(new Set(blockAssignments[p].map((t) => t.emailId))).toEqual(drawnIds);
    }

    // Every drawn email appears under both conditions equally often (2 manual, 2 tool)
    const conditionCounts: Record<string, { manual: number; tool: number }> = {};
    for (const id of drawnIds) {
      conditionCounts[id] = { manual: 0, tool: 0 };
    }

    for (const tasks of blockAssignments) {
      expect(tasks).toHaveLength(8);
      const manualTasks = tasks.filter((t) => t.condition === "manual");
      const toolTasks = tasks.filter((t) => t.condition === "tool");
      expect(manualTasks).toHaveLength(4);
      expect(toolTasks).toHaveLength(4);

      // Stratification: each condition gets 1 email from each of the 4 corpus sets
      expect(new Set(manualTasks.map((t) => t.set)).size).toBe(4);
      expect(new Set(toolTasks.map((t) => t.set)).size).toBe(4);

      for (const t of tasks) {
        conditionCounts[t.emailId][t.condition]++;
      }
    }

    for (const id of drawnIds) {
      expect(conditionCounts[id].manual).toBe(2);
      expect(conditionCounts[id].tool).toBe(2);
    }
  });

  describe("offset-based mark scoring rules", () => {
    it("whole-body mark earns nothing and is rejected by mark validation", () => {
      const item = loadCorpus("holdout-v2")[0];
      const wholeBodyMark: StudyMark = {
        part: "body",
        start: 0,
        end: item.email.email.body.length,
      };

      // Scoring earns 0 catches
      const score = scoreStudyMarks(item.truth, item.email.email, [wholeBodyMark]);
      expect(score.caughtIds).toHaveLength(0);

      // Validation throws clear error message
      expect(() => validateStudyMark(item.email.email, wholeBodyMark)).toThrow(
        "Mark the specific words, not the whole email",
      );
    });

    it("credits $429-style 4-character span and respects short phrases", () => {
      // Synthetic ground truth with a 4-character mistake "$429"
      const fakeEmail = {
        subject: "Welcome",
        preheader: "Rates from $429",
        body: "Special rate is $429 per night for a limited time.",
      };
      const fakeTruth = {
        emailId: "fake-01",
        planted: [
          {
            id: "m-price",
            errorType: "wrong_price" as const,
            expectedVerdict: "ESCALATE" as const,
            expectedReason: "NO_SOURCE" as const,
            spans: [{ part: "body" as const, text: "$429", occurrence: 1 }],
            note: "Price should be $499",
          },
        ],
        correct: [],
      };

      const start = fakeEmail.body.indexOf("$429");
      const end = start + 4;
      const score = scoreStudyMarks(fakeTruth, fakeEmail, [
        { part: "body", start, end, text: "$429" },
      ]);
      expect(score.caughtIds).toEqual(["m-price"]);
      expect(score.falseFlags).toBe(0);
    });

    it("verifies overlap vs adjacency (touching but not overlapping earns no credit)", () => {
      const fakeEmail = {
        subject: "Subject",
        preheader: "Preheader",
        body: "Prefix ABCDEF Suffix",
      };
      // Planted mistake span is "ABCDEF" from index 7 to 13
      const fakeTruth = {
        emailId: "fake-02",
        planted: [
          {
            id: "m-target",
            errorType: "wrong_price" as const,
            expectedVerdict: "ESCALATE" as const,
            expectedReason: "NO_SOURCE" as const,
            spans: [{ part: "body" as const, text: "ABCDEF", occurrence: 1 }],
            note: "Target span",
          },
        ],
        correct: [],
      };

      const plantStart = 7;
      const plantEnd = 13;

      // 1. Partial overlap: [5, 9) overlaps [7, 13)
      const overlapScore = scoreStudyMarks(fakeTruth, fakeEmail, [
        { part: "body", start: 5, end: 9 },
      ]);
      expect(overlapScore.caughtIds).toEqual(["m-target"]);

      // 2. Adjacent left: [0, 7) touches plantStart at 7 without overlapping
      const adjacentLeftScore = scoreStudyMarks(fakeTruth, fakeEmail, [
        { part: "body", start: 0, end: plantStart },
      ]);
      expect(adjacentLeftScore.caughtIds).toHaveLength(0);
      expect(adjacentLeftScore.falseFlags).toBe(1);

      // 3. Adjacent right: [13, 20) touches plantEnd at 13 without overlapping
      const adjacentRightScore = scoreStudyMarks(fakeTruth, fakeEmail, [
        { part: "body", start: plantEnd, end: 20 },
      ]);
      expect(adjacentRightScore.caughtIds).toHaveLength(0);
      expect(adjacentRightScore.falseFlags).toBe(1);
    });

    it("scores multiple marks on one mistake once and counts false flags on correct claims", () => {
      const item = loadCorpus("holdout-v2")[0];
      const planted = item.truth.planted[0];
      const spanLoc = planted.spans[0];
      const spanStart = item.email.email[spanLoc.part].indexOf(spanLoc.text);
      const spanEnd = spanStart + spanLoc.text.length;

      // Two marks on the same planted mistake
      const mark1: StudyMark = { part: spanLoc.part as "body", start: spanStart, end: spanStart + 5 };
      const mark2: StudyMark = { part: spanLoc.part as "body", start: spanStart + 2, end: spanEnd };

      // One mark on a correct claim
      const correctLoc = item.truth.correct[0];
      const correctStart = item.email.email[correctLoc.part].indexOf(correctLoc.text);
      const markCorrect: StudyMark = {
        part: correctLoc.part as "body" | "preheader" | "subject",
        start: correctStart,
        end: correctStart + correctLoc.text.length,
      };

      const score = scoreStudyMarks(item.truth, item.email.email, [mark1, mark2, markCorrect]);
      expect(score.caughtIds).toEqual([planted.id]); // Counted once!
      expect(score.falseFlags).toBe(1); // markCorrect overlaps no planted mistake
      expect(score.falseFlagsOnCorrect).toBe(1); // markCorrect overlaps a correct claim
      expect(score.falseFlagsOnCorrectClaims).toBe(1);
    });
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

  it("enforces server-side task evidence: startedAt, authoritative duration, check digest, and tool condition rejection", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "cc-evidence-"));
    for (const set of pool) cpSync(path.join(process.cwd(), "data", "corpus", set), path.join(root, "data", "corpus", set), { recursive: true });

    // Participant 1 starts with tool condition
    const session = await createStudy("P1", root);
    const toolTask = session.assignments[0];
    expect(toolTask.condition).toBe("manual"); // p=0 is manual first
    // Let's create p=1 (tool first)
    const sessionTool = await createStudy("P2", root);
    const firstToolTask = sessionTool.assignments[0];
    expect(firstToolTask.condition).toBe("tool");

    // Opening task records startedAt server-side
    await openStudyTask(sessionTool.id, firstToolTask.emailId, root);
    const opened = readStudy(sessionTool.id, root)!;
    expect(opened.assignments[0].startedAt).toBeDefined();
    const originalStart = opened.assignments[0].startedAt!;

    // Re-opening preserves original startedAt
    await openStudyTask(sessionTool.id, firstToolTask.emailId, root);
    expect(readStudy(sessionTool.id, root)!.assignments[0].startedAt).toBe(originalStart);

    // Submitting tool condition without recorded check is rejected
    await expect(
      submitStudy(sessionTool.id, firstToolTask.emailId, "tool", 5000, [], "Looked fine", 4, root),
    ).rejects.toThrow(/No ClaimCheck run recorded for this email/);

    // Record check evidence via runStudyCheck
    await runStudyCheck(sessionTool.id, firstToolTask.emailId, root);
    const withCheck = readStudy(sessionTool.id, root)!;
    expect(withCheck.assignments[0].checkDigest).toBeDefined();

    // Now submit succeeds and duration is authoritative server timing
    await submitStudy(sessionTool.id, firstToolTask.emailId, "tool", 999999, [], "Checked and approved", 5, root);
    const completed = readStudy(sessionTool.id, root)!;
    const response = completed.responses[0];
    expect(response.checkDigest).toBe(withCheck.assignments[0].checkDigest);
    expect(response.startedAt).toBe(originalStart);
    expect(response.endedAt).toBeDefined();
    expect(response.durationMs).toBeGreaterThanOrEqual(0);
    expect(response.durationMs).not.toBe(999999); // client duration ignored!
  });

  it("persists study outside Reset demo and exports JSON/CSV with new fields and backward compatibility", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "cc-study-"));
    for (const set of pool) cpSync(path.join(process.cwd(), "data", "corpus", set), path.join(root, "data", "corpus", set), { recursive: true });
    const session = await createStudy("AB", root);
    const first = session.assignments[0];
    const item = loadCorpus(first.set, root).find((x) => x.email.id === first.emailId)!;
    await openStudyTask(session.id, first.emailId, root);
    await submitStudy(session.id, first.emailId, first.condition, 120000, [item.truth.planted[0].spans[0].text], 'Found "issue", check', first.condition === "tool" ? 4 : undefined, root);
    await saveStudyBlind(session.id, { at: "2026-01-01", answers: [{ itemId: first.emailId, truth: "a", guess: "a" }], correct: 1, total: 1 }, root);

    mkdirSync(path.join(root, ".runtime"));
    writeFileSync(path.join(root, ".runtime", "state.json"), "{}");
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(root);
    // The app resolves its folders from the environment (the test setup points them at temp folders); point them at root.
    vi.stubEnv("CLAIMCHECK_RUNTIME_DIR", path.join(root, ".runtime"));
    vi.stubEnv("CLAIMCHECK_STUDY_DIR", path.join(root, ".study"));
    resetState();
    expect(existsSync(path.join(root, ".runtime"))).toBe(false);

    expect(readStudy(session.id, root)?.responses).toHaveLength(1);
    expect(allStudies(root)).toHaveLength(1);

    const stored = JSON.parse(readFileSync(path.join(root, ".study", `${session.id}.json`), "utf8"));
    expect(stored.version).toBe(2);
    expect(stored.block).toBe(0);
    expect(stored.responses[0].startedAt).toBeDefined();
    expect(stored.responses[0].endedAt).toBeDefined();

    const csv = studyToCsv(allStudies(root));
    expect(csv).toContain("durationMs,caught,plantedTotal,falseFlags");
    expect(csv).toContain("startedAt,endedAt");
    expect(csv).toContain("checkDigest");
    expect(csv).toContain('block');
    expect(csv).toContain('"Found ""issue"", check"');
    expect(csv).toContain("blindCorrect,blindTotal");

    const csvResponse = await exportStudy(new Request("http://localhost/api/study?format=csv"));
    expect(csvResponse.headers.get("Content-Type")).toContain("text/csv");
    expect(await csvResponse.text()).toContain(session.id);

    const jsonResponse = await exportStudy(new Request("http://localhost/api/study?format=json"));
    const jsonData = await jsonResponse.json();
    expect(jsonData.sessions[0].id).toBe(session.id);
    expect(jsonData.sessions[0].version).toBe(2);
    cwdSpy.mockRestore();
    vi.unstubAllEnvs();
    expect(readStudy(session.id, root)?.blind?.correct).toBe(1);

    // Backward compatibility: reading unversioned legacy file with string marks
    const legacySessionId = "11111111-1111-4111-8111-111111111111";
    writeFileSync(
      path.join(root, ".study", `${legacySessionId}.json`),
      JSON.stringify({
        id: legacySessionId,
        participantIndex: 0,
        participantCode: "OLD",
        consentAt: "2026-01-01T00:00:00.000Z",
        assignments: [{ emailId: first.emailId, set: first.set, condition: "manual", order: 1 }],
        responses: [
          {
            emailId: first.emailId,
            condition: "manual",
            durationMs: 45000,
            marks: ["free breakfast"],
            note: "Old note",
            caughtIds: ["m1"],
            plantedTotal: 1,
            falseFlags: 0,
            completedAt: "2026-01-01T00:01:00.000Z",
          },
        ],
      }),
    );
    const upgraded = readStudy(legacySessionId, root);
    expect(upgraded).not.toBeNull();
    expect(upgraded?.version).toBeGreaterThanOrEqual(2);
    expect(upgraded?.block).toBe(0);
    expect(upgraded?.responses[0].marks[0]).toEqual({
      part: "body",
      start: 0,
      end: 0,
      text: "free breakfast",
    });
  });

  it("validates server action inputs with Zod schemas", async () => {
    // startStudyAction validation
    await expect(startStudyAction("", true)).rejects.toThrow();
    await expect(startStudyAction("AB", false)).rejects.toThrow(/Consent is required/);

    // submitStudyAction validation
    await expect(
      submitStudyAction({
        sessionId: "not-a-uuid",
        emailId: "e1",
        condition: "manual",
        marks: [],
        note: "note",
      }),
    ).rejects.toThrow();

    await expect(
      submitStudyAction({
        sessionId: "11111111-1111-4111-8111-111111111111",
        emailId: "e1",
        condition: "tool",
        marks: [],
        note: "note",
        // usefulness omitted for tool condition -> should fail validation
      }),
    ).rejects.toThrow(/Rate usefulness from 1 to 5/);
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

describe("study check evidence is bound to the assigned text", () => {
  it("records a check only for the current tool task and the assigned email's exact text", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "cc-bind-"));
    const pool = ["holdout", "holdout-v2", "main", "v2"] as const;
    for (const set of pool) cpSync(path.join(process.cwd(), "data", "corpus", set), path.join(root, "data", "corpus", set), { recursive: true });
    await createStudy("P0", root); // participant 0 starts manual
    const tool = await createStudy("P1", root); // participant 1 starts with the tool condition
    const task = tool.assignments[0];
    expect(task.condition).toBe("tool");
    const item = loadCorpus(task.set, root).find((x) => x.email.id === task.emailId)!;
    const exactCampaign = campaignKey(item.email.campaign);
    const changedCampaign = campaignKey({ ...item.email.campaign, audience: `${item.email.campaign.audience} (changed)` });

    expect(isCurrentStudyToolTask(tool.id, task.emailId, textHash(item.email.email), changedCampaign, root)).toBe(false);
    expect(isCurrentStudyToolTask(tool.id, task.emailId, textHash(item.email.email), exactCampaign, root)).toBe(true);
    expect(await recordStudyCheck(tool.id, task.emailId, "digest-wrong-campaign", textHash(item.email.email), changedCampaign, root)).toEqual({ recorded: false });

    // An edited draft is not evidence that the assigned email was checked.
    const edited = { ...item.email.email, body: `${item.email.email.body} Free valet for everyone.` };
    expect(await recordStudyCheck(tool.id, task.emailId, "digest-of-edited", textHash(edited), exactCampaign, root)).toEqual({ recorded: false });
    expect(readStudy(tool.id, root)!.assignments[0].checkDigest).toBeUndefined();

    // A task that isn't the current one doesn't record either.
    const later = tool.assignments[5];
    const laterItem = loadCorpus(later.set, root).find((x) => x.email.id === later.emailId)!;
    expect(await recordStudyCheck(tool.id, later.emailId, "digest-later", textHash(laterItem.email.email), campaignKey(laterItem.email.campaign), root)).toEqual({ recorded: false });

    // The exact assigned text records the digest on the current task.
    expect(await recordStudyCheck(tool.id, task.emailId, "digest-exact", textHash(item.email.email), exactCampaign, root)).toEqual({ recorded: true });
    expect(readStudy(tool.id, root)!.assignments[0].checkDigest).toBe("digest-exact");
  });

  it("rejects legacy free-text marks in new submissions", async () => {
    await expect(submitStudyAction({ sessionId: "00000000-0000-4000-8000-000000000000", emailId: "x", condition: "manual", marks: ["whole email"], note: "" })).rejects.toThrow();
  });
});
