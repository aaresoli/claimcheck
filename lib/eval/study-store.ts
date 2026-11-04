import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { loadCorpus, type CorpusSet } from "@/lib/eval/corpus";
import {
  assignStudy,
  scoreStudyMarks,
  validateStudyMark,
  type Condition,
  type StudyBlindResult,
  type StudyMark,
  type StudySession,
} from "@/lib/eval/study";
import { effectiveRegistry } from "@/lib/runtime/store";
import { checkEmail } from "@/lib/pipeline";
import { campaignKey, resultDigest, textHash } from "@/lib/review/hash";

export const STUDY_SETS: CorpusSet[] = ["main", "v2", "holdout", "holdout-v2"];
const dir = (root: string) => path.join(root, ".study");
const file = (root: string, id: string) => path.join(dir(root), `${id}.json`);
const validId = (id: string) => /^[0-9a-f-]{36}$/.test(id);

let queue: Promise<unknown> = Promise.resolve();
function serialize<T>(fn: () => T): Promise<T> {
  const result = queue.then(fn);
  queue = result.catch(() => undefined);
  return result;
}

export function readStudy(id: string, root = process.cwd()): StudySession | null {
  if (!validId(id)) return null;
  try {
    const raw = JSON.parse(readFileSync(file(root, id), "utf8")) as Record<string, unknown>;
    return upgradeSession(raw);
  } catch {
    return null;
  }
}

/** Upgrade older stored schemas without crashing. */
function upgradeSession(raw: Record<string, unknown>): StudySession {
  const version = typeof raw.version === "number" ? raw.version : 1;
  const participantIndex = typeof raw.participantIndex === "number" ? raw.participantIndex : 0;
  const block = typeof raw.block === "number" ? raw.block : Math.floor(participantIndex / 4);

  const rawAssignments = Array.isArray(raw.assignments) ? raw.assignments : [];
  const assignments = rawAssignments.map((a: Record<string, unknown>, i: number) => ({
    emailId: String(a.emailId ?? ""),
    set: a.set as CorpusSet,
    condition: a.condition as Condition,
    order: typeof a.order === "number" ? a.order : i + 1,
    block: typeof a.block === "number" ? a.block : block,
    startedAt: typeof a.startedAt === "string" ? a.startedAt : undefined,
    checkDigest: typeof a.checkDigest === "string" ? a.checkDigest : undefined,
  }));

  const rawResponses = Array.isArray(raw.responses) ? raw.responses : [];
  const responses = rawResponses.map((r: Record<string, unknown>) => {
    const marks: StudyMark[] = Array.isArray(r.marks)
      ? r.marks.map((m: unknown) => {
          if (typeof m === "string") {
            return { part: "body" as const, start: 0, end: 0, text: m };
          }
          if (m && typeof m === "object") {
            const obj = m as Record<string, unknown>;
            return {
              part: (obj.part as StudyMark["part"]) ?? "body",
              start: typeof obj.start === "number" ? obj.start : 0,
              end: typeof obj.end === "number" ? obj.end : 0,
              text: typeof obj.text === "string" ? obj.text : undefined,
            };
          }
          return { part: "body" as const, start: 0, end: 0, text: String(m) };
        })
      : [];

    const durationMs = typeof r.durationMs === "number" ? r.durationMs : 0;
    const completedAt = typeof r.completedAt === "string" ? r.completedAt : new Date().toISOString();
    const startedAt = typeof r.startedAt === "string" ? r.startedAt : completedAt;
    const endedAt = typeof r.endedAt === "string" ? r.endedAt : completedAt;
    const falseFlagsOnCorrect = typeof r.falseFlagsOnCorrect === "number" ? r.falseFlagsOnCorrect : 0;

    return {
      emailId: String(r.emailId ?? ""),
      condition: r.condition as Condition,
      durationMs,
      marks,
      note: String(r.note ?? ""),
      usefulness: typeof r.usefulness === "number" ? r.usefulness : undefined,
      caughtIds: Array.isArray(r.caughtIds) ? r.caughtIds.map(String) : [],
      plantedTotal: typeof r.plantedTotal === "number" ? r.plantedTotal : 0,
      falseFlags: typeof r.falseFlags === "number" ? r.falseFlags : 0,
      falseFlagsOnCorrect,
      falseFlagsOnCorrectClaims: falseFlagsOnCorrect,
      startedAt,
      endedAt,
      checkDigest: typeof r.checkDigest === "string" ? r.checkDigest : undefined,
      completedAt,
    };
  });

  return {
    version: Math.max(version, 2),
    id: String(raw.id ?? ""),
    participantIndex,
    participantCode: String(raw.participantCode ?? ""),
    block,
    consentAt: String(raw.consentAt ?? new Date().toISOString()),
    assignments,
    responses,
    blind: raw.blind as StudyBlindResult | undefined,
  };
}

export function allStudies(root = process.cwd()): StudySession[] {
  try {
    return readdirSync(dir(root))
      .filter((f) => validId(f.replace(/\.json$/, "")) && f.endsWith(".json"))
      .map((f) => readStudy(f.slice(0, -5), root))
      .filter((s): s is StudySession => Boolean(s))
      .sort((a, b) => a.participantIndex - b.participantIndex);
  } catch {
    return [];
  }
}

function writeStudy(session: StudySession, root: string) {
  mkdirSync(dir(root), { recursive: true });
  const target = file(root, session.id);
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(session, null, 2) + "\n");
  renameSync(tmp, target);
}

export function createStudy(participantCode: string, root = process.cwd()): Promise<StudySession> {
  return serialize(() => {
    const participantIndex = allStudies(root).length;
    const pool = STUDY_SETS.flatMap((set) => loadCorpus(set, root).map((item) => ({ set, item })));
    const block = Math.floor(participantIndex / 4);
    const session: StudySession = {
      version: 2,
      id: randomUUID(),
      participantIndex,
      participantCode: participantCode.trim().slice(0, 40),
      block,
      consentAt: new Date().toISOString(),
      assignments: assignStudy(participantIndex, pool),
      responses: [],
    };
    writeStudy(session, root);
    return session;
  });
}

/** Record server-side startedAt when opening a study task. */
export function openStudyTask(sessionId: string, emailId: string, root = process.cwd()): Promise<StudySession> {
  return serialize(() => {
    const session = readStudy(sessionId, root);
    if (!session) throw new Error("Study session not found");
    const assignment = session.assignments.find((a) => a.emailId === emailId);
    if (!assignment) throw new Error("Task not found in study session");
    if (!assignment.startedAt) {
      assignment.startedAt = new Date().toISOString();
      writeStudy(session, root);
    }
    return session;
  });
}

/**
 * True when (sessionId, emailId) is a participant's current task, in the tool condition, and `checkedTextHash` is the
 * assigned email's exact text and campaign. Used to let a study participant (not a persona) run the check on that one email.
 */
export function isCurrentStudyToolTask(sessionId: string, emailId: string, checkedTextHash: string, checkedCampaignKey: string, root = process.cwd()): boolean {
  const session = readStudy(sessionId, root);
  const current = session?.assignments[session.responses.length];
  if (!session || !current || current.emailId !== emailId || current.condition !== "tool") return false;
  const item = loadCorpus(current.set, root).find((x) => x.email.id === emailId);
  return Boolean(item && textHash(item.email.email) === checkedTextHash && campaignKey(item.email.campaign) === checkedCampaignKey);
}

/**
 * Store the check's result digest on the current task when ClaimCheck runs in the tool condition. It counts only for
 * the participant's current task, only in the tool condition, and only if the checked text is the assigned email's
 * exact text and campaign (an edited draft or campaign is not evidence that the assigned email was checked).
 * Otherwise nothing is recorded.
 */
export function recordStudyCheck(
  sessionId: string,
  emailId: string,
  checkDigest: string,
  checkedTextHash: string,
  checkedCampaignKey: string,
  root = process.cwd(),
): Promise<{ recorded: boolean }> {
  return serialize(() => {
    const session = readStudy(sessionId, root);
    if (!session) return { recorded: false };
    const current = session.assignments[session.responses.length];
    if (!current || current.emailId !== emailId || current.condition !== "tool") return { recorded: false };
    const item = loadCorpus(current.set, root).find((x) => x.email.id === emailId);
    if (!item || textHash(item.email.email) !== checkedTextHash || campaignKey(item.email.campaign) !== checkedCampaignKey) return { recorded: false };
    current.checkDigest = checkDigest;
    writeStudy(session, root);
    return { recorded: true };
  });
}

/** Run checkEmail server-side for the assigned email and record its result digest. */
export function runStudyCheck(sessionId: string, emailId: string, root = process.cwd()): Promise<StudySession> {
  return serialize(() => {
    const session = readStudy(sessionId, root);
    if (!session) throw new Error("Study session not found");
    const assignment = session.assignments.find((a) => a.emailId === emailId);
    if (!assignment) throw new Error("Task not found in study session");
    const item = loadCorpus(assignment.set, root).find((x) => x.email.id === emailId);
    if (!item) throw new Error("Email missing from study corpus");
    const check = checkEmail(item.email.email, item.email.campaign, effectiveRegistry());
    assignment.checkDigest = resultDigest(check.claims, check.verdicts, check.emailChecks);
    writeStudy(session, root);
    return session;
  });
}

export function submitStudy(
  id: string,
  emailId: string,
  condition: Condition,
  _ignoredClientDurationMs: number,
  marks: Array<StudyMark | string>,
  note: string,
  usefulness?: number,
  root = process.cwd(),
): Promise<StudySession> {
  return serialize(() => {
    const session = readStudy(id, root);
    if (!session) throw new Error("Study session not found");
    const next = session.assignments[session.responses.length];
    if (!next || next.emailId !== emailId || next.condition !== condition) {
      throw new Error("This email is not the current study task");
    }

    if (marks.length > 50) throw new Error("Too many marks");

    // Server authoritative timing
    const endedAt = new Date().toISOString();
    const startedAt = next.startedAt ?? session.consentAt;
    const durationMs = Math.max(0, new Date(endedAt).getTime() - new Date(startedAt).getTime());

    // Tool condition validation & evidence
    if (condition === "tool") {
      if (!Number.isInteger(usefulness) || usefulness! < 1 || usefulness! > 5) {
        throw new Error("Rate usefulness from 1 to 5");
      }
      if (!next.checkDigest) {
        throw new Error("No ClaimCheck run recorded for this email. Run the check before recording your decision.");
      }
    }

    const item = loadCorpus(next.set, root).find((x) => x.email.id === emailId);
    if (!item) throw new Error("Email missing from study corpus");

    // Validate marks
    for (const m of marks) {
      if (typeof m !== "string") {
        validateStudyMark(item.email.email, m);
      }
    }

    const score = scoreStudyMarks(item.truth, item.email.email, marks);

    // Save response with offset-based marks and server evidence
    const savedMarks: StudyMark[] = marks.map((m) => {
      if (typeof m === "string") {
        const needle = m.trim();
        const parts: Array<"subject" | "preheader" | "body"> = ["subject", "preheader", "body"];
        const found = parts.find((p) => item.email.email[p].includes(needle)) ?? "body";
        const start = item.email.email[found].indexOf(needle);
        return { part: found, start: Math.max(0, start), end: Math.max(0, start + needle.length), text: needle };
      }
      return m;
    });

    session.responses.push({
      emailId,
      condition,
      durationMs,
      marks: savedMarks,
      note: note.slice(0, 2000),
      ...(condition === "tool" ? { usefulness, checkDigest: next.checkDigest } : {}),
      startedAt,
      endedAt,
      ...score,
      completedAt: endedAt,
    });

    writeStudy(session, root);
    return session;
  });
}

export function saveStudyBlind(id: string, blind: StudyBlindResult, root = process.cwd()): Promise<void> {
  return serialize(() => {
    const session = readStudy(id, root);
    if (!session) throw new Error("Study session not found");
    if (session.blind) throw new Error("Blind test already recorded for this participant");
    session.blind = blind;
    writeStudy(session, root);
  });
}

const csvCell = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;

export function studyToCsv(sessions: StudySession[]): string {
  const columns = [
    "sessionId",
    "participantIndex",
    "participantCode",
    "block",
    "order",
    "emailId",
    "condition",
    "startedAt",
    "endedAt",
    "durationMs",
    "caught",
    "plantedTotal",
    "falseFlags",
    "falseFlagsOnCorrect",
    "checkDigest",
    "usefulness",
    "marks",
    "note",
    "completedAt",
    "blindCorrect",
    "blindTotal",
  ];

  const rows = sessions.flatMap((s) =>
    s.responses.map((r, i) => {
      const marksString = r.marks
        .map((m) => `${m.part}:${m.start}-${m.end}:${m.text ?? ""}`)
        .join(" | ");
      return [
        s.id,
        s.participantIndex,
        s.participantCode,
        s.block ?? Math.floor(s.participantIndex / 4),
        i + 1,
        r.emailId,
        r.condition,
        r.startedAt ?? "",
        r.endedAt ?? "",
        r.durationMs,
        r.caughtIds.length,
        r.plantedTotal,
        r.falseFlags,
        r.falseFlagsOnCorrect ?? 0,
        r.checkDigest ?? "",
        r.usefulness ?? "",
        marksString,
        r.note,
        r.completedAt,
        s.blind?.correct ?? "",
        s.blind?.total ?? "",
      ];
    }),
  );

  return [columns.join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n") + "\r\n";
}
