import type { CorpusItem, CorpusSet, GroundTruth } from "@/lib/eval/corpus";
import type { Campaign, EmailDraft, Source } from "@/lib/domain/schemas";
import { selectSources } from "@/lib/scope/assess";

export type Condition = "manual" | "tool";
export interface StudyAssignment { emailId: string; set: CorpusSet; condition: Condition; order: number }
export interface StudyResponse {
  emailId: string; condition: Condition; durationMs: number; marks: string[]; note: string; usefulness?: number;
  caughtIds: string[]; plantedTotal: number; falseFlags: number; completedAt: string;
}
export interface StudyBlindResult { at: string; answers: Array<{ itemId: string; truth: string; guess: string }>; correct: number; total: number }
export interface StudySession { id: string; participantIndex: number; participantCode: string; consentAt: string; assignments: StudyAssignment[]; responses: StudyResponse[]; blind?: StudyBlindResult }

/** Deterministic AB/BA order. Every participant receives eight distinct planted emails. */
export function assignStudy(participantIndex: number, pool: Array<{ set: CorpusSet; item: CorpusItem }>): StudyAssignment[] {
  if (!Number.isInteger(participantIndex) || participantIndex < 0) throw new Error("Participant index must be a nonnegative integer");
  const eligible = pool.filter(({ item }) => item.truth.planted.length > 0).sort((a, b) => a.item.email.id.localeCompare(b.item.email.id));
  if (new Set(eligible.map((x) => x.item.email.id)).size < 8) throw new Error("The study needs eight distinct emails with planted mistakes");
  const picked = Array.from({ length: 8 }, (_, i) => eligible[(participantIndex * 8 + i) % eligible.length]);
  const first: Condition = participantIndex % 2 === 0 ? "manual" : "tool";
  return picked.map((x, i) => ({ emailId: x.item.email.id, set: x.set, condition: i < 4 ? first : first === "manual" ? "tool" : "manual", order: i + 1 }));
}

const normalized = (s: string) => s.trim().toLocaleLowerCase().replace(/\s+/g, " ");
const matches = (a: string, b: string) => {
  const x = normalized(a), y = normalized(b);
  return x.length >= 5 && y.length >= 5 && (x.includes(y) || y.includes(x));
};

/** Count unique planted mistakes caught. Each unsupported mark is one false flag. */
export function scoreStudyMarks(truth: GroundTruth, email: EmailDraft, rawMarks: string[]): { caughtIds: string[]; plantedTotal: number; falseFlags: number } {
  const marks = rawMarks.map((m) => m.trim()).filter(Boolean);
  for (const mark of marks) if (![email.subject, email.preheader, email.body].some((part) => normalized(part).includes(normalized(mark)))) throw new Error(`Marked text is not in the email: ${mark}`);
  const caughtIds = truth.planted.filter((mistake) => marks.some((mark) => mistake.spans.some((span) => matches(mark, span.text)))).map((mistake) => mistake.id);
  const falseFlags = marks.filter((mark) => !truth.planted.some((mistake) => mistake.spans.some((span) => matches(mark, span.text)))).length;
  return { caughtIds, plantedTotal: truth.planted.length, falseFlags };
}

/** Packet keeps spatially relevant records, including draft/expired records, with their status and date windows. */
export function sourcePacket(campaign: Campaign, sources: Source[]): Source[] {
  const scoped = selectSources(campaign, sources);
  return [...scoped.included, ...scoped.excluded]
    .filter(({ assessment }) => assessment.brandInScope && assessment.propertyInScope && assessment.regionInScope)
    .map(({ source }) => source).sort((a, b) => a.id.localeCompare(b.id));
}

/** Paired mean-difference interval (tool minus manual), using a deterministic participant bootstrap. */
export function pairedBootstrap(differences: number[], draws = 2000): { mean: number; low: number; high: number; n: number } {
  const n = differences.length;
  if (!n) return { mean: 0, low: Number.NaN, high: Number.NaN, n: 0 };
  const mean = differences.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { mean, low: mean, high: mean, n };
  let seed = 0x12345678;
  const samples: number[] = [];
  for (let j = 0; j < draws; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      sum += differences[(seed >>> 0) % n];
    }
    samples.push(sum / n);
  }
  samples.sort((a, b) => a - b);
  return { mean, low: samples[Math.floor(0.025 * (draws - 1))], high: samples[Math.ceil(0.975 * (draws - 1))], n };
}

/** One paired difference per completed participant; tool minus manual. */
export function studyDifferences(sessions: StudySession[]): { timeMinutes: number[]; catchRate: number[]; falseFlags: number[] } {
  const out = { timeMinutes: [] as number[], catchRate: [] as number[], falseFlags: [] as number[] };
  for (const session of sessions) {
    if (session.responses.length !== session.assignments.length || session.assignments.length !== 8) continue;
    const manual = session.responses.filter((r) => r.condition === "manual"), tool = session.responses.filter((r) => r.condition === "tool");
    if (manual.length !== 4 || tool.length !== 4) continue;
    const avgTime = (rows: StudyResponse[]) => rows.reduce((n, r) => n + r.durationMs, 0) / rows.length / 60000;
    const catchRate = (rows: StudyResponse[]) => rows.reduce((n, r) => n + r.caughtIds.length, 0) / rows.reduce((n, r) => n + r.plantedTotal, 0);
    const avgFalse = (rows: StudyResponse[]) => rows.reduce((n, r) => n + r.falseFlags, 0) / rows.length;
    out.timeMinutes.push(avgTime(tool) - avgTime(manual));
    out.catchRate.push(catchRate(tool) - catchRate(manual));
    out.falseFlags.push(avgFalse(tool) - avgFalse(manual));
  }
  return out;
}
