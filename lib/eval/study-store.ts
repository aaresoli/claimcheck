import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { loadCorpus, type CorpusSet } from "@/lib/eval/corpus";
import { assignStudy, scoreStudyMarks, type Condition, type StudyBlindResult, type StudySession } from "@/lib/eval/study";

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
  try { return JSON.parse(readFileSync(file(root, id), "utf8")) as StudySession; } catch { return null; }
}
export function allStudies(root = process.cwd()): StudySession[] {
  try { return readdirSync(dir(root)).filter((f) => validId(f.replace(/\.json$/, "")) && f.endsWith(".json")).map((f) => readStudy(f.slice(0, -5), root)).filter((s): s is StudySession => Boolean(s)).sort((a, b) => a.participantIndex - b.participantIndex); }
  catch { return []; }
}
function writeStudy(session: StudySession, root: string) {
  mkdirSync(dir(root), { recursive: true });
  const target = file(root, session.id), tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(session, null, 2) + "\n"); renameSync(tmp, target);
}
export function createStudy(participantCode: string, root = process.cwd()): Promise<StudySession> {
  return serialize(() => {
    const participantIndex = allStudies(root).length;
    const pool = STUDY_SETS.flatMap((set) => loadCorpus(set, root).map((item) => ({ set, item })));
    const session: StudySession = { id: randomUUID(), participantIndex, participantCode: participantCode.trim().slice(0, 40), consentAt: new Date().toISOString(), assignments: assignStudy(participantIndex, pool), responses: [] };
    writeStudy(session, root); return session;
  });
}
export function submitStudy(id: string, emailId: string, condition: Condition, durationMs: number, marks: string[], note: string, usefulness?: number, root = process.cwd()): Promise<StudySession> {
  return serialize(() => {
    const session = readStudy(id, root);
    if (!session) throw new Error("Study session not found");
    const next = session.assignments[session.responses.length];
    if (!next || next.emailId !== emailId || next.condition !== condition) throw new Error("This email is not the current study task");
    if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 3_600_000) throw new Error("Invalid review time");
    if (marks.length > 50 || marks.some((m) => m.length > 500)) throw new Error("Too many marks");
    if (condition === "tool" && (!Number.isInteger(usefulness) || usefulness! < 1 || usefulness! > 5)) throw new Error("Rate usefulness from 1 to 5");
    const item = loadCorpus(next.set, root).find((x) => x.email.id === emailId);
    if (!item) throw new Error("Email missing from study corpus");
    const score = scoreStudyMarks(item.truth, item.email.email, marks);
    session.responses.push({ emailId, condition, durationMs, marks, note: note.slice(0, 2000), ...(condition === "tool" ? { usefulness } : {}), ...score, completedAt: new Date().toISOString() });
    writeStudy(session, root); return session;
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
  const columns = ["sessionId", "participantIndex", "participantCode", "order", "emailId", "condition", "durationMs", "caught", "plantedTotal", "falseFlags", "usefulness", "marks", "note", "completedAt", "blindCorrect", "blindTotal"];
  const rows = sessions.flatMap((s) => s.responses.map((r, i) => [s.id, s.participantIndex, s.participantCode, i + 1, r.emailId, r.condition, r.durationMs, r.caughtIds.length, r.plantedTotal, r.falseFlags, r.usefulness ?? "", r.marks.join(" | "), r.note, r.completedAt, s.blind?.correct ?? "", s.blind?.total ?? ""]));
  return [columns.join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n") + "\r\n";
}
