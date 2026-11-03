import type { CorpusItem, CorpusSet, GroundTruth } from "@/lib/eval/corpus";
import type { Campaign, EmailDraft, Source } from "@/lib/domain/schemas";
import { selectSources } from "@/lib/scope/assess";
import { sentenceAt, splitSentences } from "@/lib/extract/text";

export function locateSpan(
  draft: EmailDraft,
  ref: { part: string; text: string; occurrence: number },
): { start: number; end: number } | null {
  const text = draft[ref.part as keyof EmailDraft];
  if (typeof text !== "string") return null;
  let from = 0;
  for (let i = 0; i < ref.occurrence; i++) {
    const idx = text.indexOf(ref.text, from);
    if (idx < 0) return null;
    if (i === ref.occurrence - 1) return { start: idx, end: idx + ref.text.length };
    from = idx + ref.text.length;
  }
  return null;
}

export type Condition = "manual" | "tool";
export type EmailPart = "subject" | "preheader" | "body";

export interface StudyMark {
  part: EmailPart;
  start: number;
  end: number;
  text?: string;
}

export interface StudyAssignment {
  emailId: string;
  set: CorpusSet;
  condition: Condition;
  order: number;
  block?: number;
  startedAt?: string;
  checkDigest?: string;
}

export interface StudyResponse {
  emailId: string;
  condition: Condition;
  durationMs: number;
  marks: StudyMark[];
  note: string;
  usefulness?: number;
  caughtIds: string[];
  plantedTotal: number;
  falseFlags: number;
  falseFlagsOnCorrect?: number;
  falseFlagsOnCorrectClaims?: number;
  startedAt?: string;
  endedAt?: string;
  checkDigest?: string;
  completedAt: string;
}

export interface StudyBlindResult {
  at: string;
  answers: Array<{ itemId: string; truth: string; guess: string }>;
  correct: number;
  total: number;
}

export interface StudySession {
  version?: number;
  id: string;
  participantIndex: number;
  participantCode: string;
  block?: number;
  consentAt: string;
  assignments: StudyAssignment[];
  responses: StudyResponse[];
  blind?: StudyBlindResult;
}

export function maxAllowedMarkLength(text: string, start: number): number {
  const sentences = splitSentences(text);
  const sentence = sentenceAt(sentences, start);
  const sentenceLen = sentence ? sentence.end - sentence.start : 0;
  return Math.max(80, sentenceLen);
}

export function validateStudyMark(draft: EmailDraft, mark: StudyMark): void {
  if (!["subject", "preheader", "body"].includes(mark.part)) {
    throw new Error(`Invalid mark part: ${mark.part}`);
  }
  const text = draft[mark.part];
  if (!Number.isInteger(mark.start) || !Number.isInteger(mark.end) || mark.start < 0 || mark.end <= mark.start || mark.end > text.length) {
    throw new Error("Invalid mark range");
  }
  const maxLen = maxAllowedMarkLength(text, mark.start);
  if (mark.end - mark.start > maxLen) {
    throw new Error("Mark the specific words, not the whole email");
  }
}

/**
 * Deterministic counterbalanced 2x2 crossover design.
 * For participant p, draws 8 distinct emails from the eligible pool (sets with planted mistakes),
 * stratified across sets so both conditions get a comparable mix of sets.
 * Over each block of 4 participants, every drawn email appears under both conditions equally often (2 manual, 2 tool),
 * and the order (manual first / tool first) alternates.
 */
export function assignStudy(participantIndex: number, pool: Array<{ set: CorpusSet; item: CorpusItem }>): StudyAssignment[] {
  if (!Number.isInteger(participantIndex) || participantIndex < 0) {
    throw new Error("Participant index must be a nonnegative integer");
  }
  const eligible = pool.filter(({ item }) => item.truth.planted.length > 0);
  const uniqueIds = new Set(eligible.map((x) => x.item.email.id));
  if (uniqueIds.size < 8) {
    throw new Error("The study needs eight distinct emails with planted mistakes");
  }

  const bySet = new Map<CorpusSet, Array<{ set: CorpusSet; item: CorpusItem }>>();
  for (const entry of eligible) {
    if (!bySet.has(entry.set)) bySet.set(entry.set, []);
    bySet.get(entry.set)!.push(entry);
  }
  for (const list of bySet.values()) {
    list.sort((a, b) => a.item.email.id.localeCompare(b.item.email.id));
  }
  const sortedSets = [...bySet.keys()].sort((a, b) => a.localeCompare(b));

  const block = Math.floor(participantIndex / 4);
  const withinBlock = participantIndex % 4;

  // Stratified selection of 4 emails for Group A and 4 emails for Group B.
  const groupA: Array<{ set: CorpusSet; item: CorpusItem }> = [];
  const groupB: Array<{ set: CorpusSet; item: CorpusItem }> = [];
  const chosenIds = new Set<string>();

  // Distribute 4 slots for A and 4 slots for B round-robin across sets
  for (let slot = 0; slot < 4; slot++) {
    const setKey = sortedSets[slot % sortedSets.length];
    const items = bySet.get(setKey)!;
    // Find next available item for A
    let offsetA = (block * 2 + slot) % items.length;
    let attemptsA = 0;
    while (attemptsA < items.length && chosenIds.has(items[offsetA].item.email.id)) {
      offsetA = (offsetA + 1) % items.length;
      attemptsA++;
    }
    const itemA = items[offsetA];
    chosenIds.add(itemA.item.email.id);
    groupA.push(itemA);

    // Find next available item for B
    let offsetB = (block * 2 + slot + 1) % items.length;
    let attemptsB = 0;
    while (attemptsB < items.length && chosenIds.has(items[offsetB].item.email.id)) {
      offsetB = (offsetB + 1) % items.length;
      attemptsB++;
    }
    const itemB = items[offsetB];
    chosenIds.add(itemB.item.email.id);
    groupB.push(itemB);
  }

  // Counterbalanced assignment over blocks of 4:
  // p % 4 === 0: manual (Group A), tool (Group B) -> manual first
  // p % 4 === 1: tool (Group A), manual (Group B) -> tool first
  // p % 4 === 2: manual (Group B), tool (Group A) -> manual first
  // p % 4 === 3: tool (Group B), manual (Group A) -> tool first
  let firstGroup: Array<{ set: CorpusSet; item: CorpusItem }>;
  let secondGroup: Array<{ set: CorpusSet; item: CorpusItem }>;
  let firstCondition: Condition;
  let secondCondition: Condition;

  if (withinBlock === 0) {
    firstGroup = groupA; secondGroup = groupB;
    firstCondition = "manual"; secondCondition = "tool";
  } else if (withinBlock === 1) {
    firstGroup = groupA; secondGroup = groupB;
    firstCondition = "tool"; secondCondition = "manual";
  } else if (withinBlock === 2) {
    firstGroup = groupB; secondGroup = groupA;
    firstCondition = "manual"; secondCondition = "tool";
  } else {
    firstGroup = groupB; secondGroup = groupA;
    firstCondition = "tool"; secondCondition = "manual";
  }

  const out: StudyAssignment[] = [];
  firstGroup.forEach((x, i) => {
    out.push({ emailId: x.item.email.id, set: x.set, condition: firstCondition, order: i + 1, block });
  });
  secondGroup.forEach((x, i) => {
    out.push({ emailId: x.item.email.id, set: x.set, condition: secondCondition, order: i + 5, block });
  });

  return out;
}

function normalizeMark(raw: StudyMark | string, email: EmailDraft): StudyMark {
  if (typeof raw === "string") {
    const needle = raw.trim();
    if (!needle) throw new Error("Mark text cannot be empty");
    const parts: EmailPart[] = ["subject", "preheader", "body"];
    const foundPart = parts.find((p) => email[p].includes(needle));
    if (!foundPart) throw new Error(`Marked text is not in the email: ${raw}`);
    const start = email[foundPart].indexOf(needle);
    return { part: foundPart, start, end: start + needle.length, text: needle };
  }
  if (!["subject", "preheader", "body"].includes(raw.part)) {
    throw new Error(`Invalid mark part: ${raw.part}`);
  }
  const text = email[raw.part];
  if (!Number.isInteger(raw.start) || !Number.isInteger(raw.end) || raw.start < 0 || raw.end <= raw.start || raw.end > text.length) {
    throw new Error("Invalid mark range");
  }
  return { part: raw.part, start: raw.start, end: raw.end, text: raw.text ?? text.slice(raw.start, raw.end) };
}

function marksOverlap(a: { part: EmailPart; start: number; end: number }, b: { part: EmailPart; start: number; end: number }): boolean {
  return a.part === b.part && Math.max(a.start, b.start) < Math.min(a.end, b.end);
}

/**
 * Score offset-based marks against ground truth.
 * - A planted mistake is caught when a valid mark overlaps its span.
 * - Adjacency (touching without overlap) does not count.
 * - Multiple marks on one mistake count once.
 * - Marks longer than max(80 chars, sentence length) are invalid and earn 0 catches.
 * - Marks overlapping no planted span count as false flags.
 * - Marks overlapping a ground-truth correct claim additionally count as false flags on correct claims.
 */
export function scoreStudyMarks(
  truth: GroundTruth,
  email: EmailDraft,
  rawMarks: Array<StudyMark | string>,
): {
  caughtIds: string[];
  plantedTotal: number;
  falseFlags: number;
  falseFlagsOnCorrect: number;
  falseFlagsOnCorrectClaims: number;
} {
  const marks = rawMarks.map((m) => normalizeMark(m, email));

  // Determine validity of each mark
  const markInfo = marks.map((m) => {
    const text = email[m.part];
    const maxLen = maxAllowedMarkLength(text, m.start);
    const isValid = (m.end - m.start) <= maxLen;
    return { mark: m, isValid };
  });

  const caughtIdSet = new Set<string>();

  // Locate planted mistake spans
  const plantedSpans = truth.planted.map((mistake) => {
    const spans = mistake.spans
      .map((s) => {
        const loc = locateSpan(email, s);
        return loc ? { part: s.part as EmailPart, start: loc.start, end: loc.end } : null;
      })
      .filter((loc): loc is { part: EmailPart; start: number; end: number } => Boolean(loc));
    return { mistakeId: mistake.id, spans };
  });

  // Score catches from valid marks only
  for (const p of plantedSpans) {
    for (const { mark, isValid } of markInfo) {
      if (!isValid) continue;
      if (p.spans.some((s) => marksOverlap(mark, s))) {
        caughtIdSet.add(p.mistakeId);
      }
    }
  }

  // Count false flags: any mark overlapping no planted span
  let falseFlags = 0;
  for (const { mark, isValid } of markInfo) {
    if (!isValid) {
      falseFlags++;
      continue;
    }
    const hitPlanted = plantedSpans.some((p) => p.spans.some((s) => marksOverlap(mark, s)));
    if (!hitPlanted) {
      falseFlags++;
    }
  }

  // Locate correct claim spans
  const correctSpans = truth.correct
    .map((c) => {
      const loc = locateSpan(email, c);
      return loc ? { part: c.part as EmailPart, start: loc.start, end: loc.end } : null;
    })
    .filter((loc): loc is { part: EmailPart; start: number; end: number } => Boolean(loc));

  // Count false flags on correct claims
  let falseFlagsOnCorrect = 0;
  for (const { mark } of markInfo) {
    if (correctSpans.some((c) => marksOverlap(mark, c))) {
      falseFlagsOnCorrect++;
    }
  }

  return {
    caughtIds: [...caughtIdSet],
    plantedTotal: truth.planted.length,
    falseFlags,
    falseFlagsOnCorrect,
    falseFlagsOnCorrectClaims: falseFlagsOnCorrect,
  };
}

/** Packet keeps spatially relevant records, including draft/expired records, with their status and date windows. */
export function sourcePacket(campaign: Campaign, sources: Source[]): Source[] {
  const scoped = selectSources(campaign, sources);
  return [...scoped.included, ...scoped.excluded]
    .filter(({ assessment }) => assessment.brandInScope && assessment.propertyInScope && assessment.regionInScope)
    .map(({ source }) => source)
    .sort((a, b) => a.id.localeCompare(b.id));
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
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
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
    const manual = session.responses.filter((r) => r.condition === "manual");
    const tool = session.responses.filter((r) => r.condition === "tool");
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
