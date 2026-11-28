import { TARGETS } from "./harness";
import { plural } from "@/lib/format";
import { formatInterval, wilson } from "./stats";
import type { StudySession } from "./study";

/**
 * The five targets the team committed to in its evaluation plan (BUILD_BRIEF.md §1), each with the evidence the
 * repository actually holds and an honest status. Pure: the caller loads the result files and the study store, so the
 * overview and the tests read the same rows. A target is "met" only when its evidence clears it; a catch rate whose 95%
 * interval straddles the target is "not shown to be met", and a measure that needs people stays "not measured" until
 * the study store holds their sessions.
 */
export type TargetStatus = "met" | "not_shown" | "below" | "not_measured";

export interface TargetRow {
  id: "catch_rate" | "provenance" | "brand_tell" | "review_time" | "usefulness";
  label: string;
  /** The committed target, as worded in the plan. */
  target: string;
  /** The measured result, or what stands in for it. */
  result: string;
  status: TargetStatus;
  /** Where the number comes from and what it does not show. */
  note: string;
  href: string;
}

export interface TargetInputs {
  /** The blind set's frozen first runs: rules only, and with the model where recorded. */
  blind?: { name: string; rules: { caught: number; planted: number }; model?: { caught: number; planted: number } };
  /** Verdicts showing a source (or an explicit "no source found") and an owner, over every scored set. */
  provenance: { complete: number; total: number; sets: number };
  /** Human-study sessions (lib/eval/study-store.ts); empty while the study is on hold. */
  study: StudySession[];
  /** Voice-score separation at the floor (eval-results/voice-separation.json, development drafts): a machine proxy. */
  voiceProxy?: { floor: number; n: number; ownPass: number; otherPass: number };
}

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

export function committedTargets(i: TargetInputs): TargetRow[] {
  return [catchRow(i), provenanceRow(i), brandTellRow(i), reviewTimeRow(i), usefulnessRow(i)];
}

function catchRow(i: TargetInputs): TargetRow {
  const base = { id: "catch_rate" as const, label: "Planted mistakes caught (primary measure)", target: `≥ ${pct(TARGETS.catchRate)}`, href: "/research#first-contact" };
  if (!i.blind) return { ...base, result: "No blind first run recorded", status: "not_measured", note: "Score a set written blind, once, before any change." };
  const modes = [{ label: "rules only", ...i.blind.rules }, ...(i.blind.model ? [{ label: "with the local model", ...i.blind.model }] : [])].map((m) => ({ ...m, ci: wilson(m.caught, m.planted) }));
  const status: TargetStatus = modes.some((m) => m.ci.low >= TARGETS.catchRate) ? "met" : modes.every((m) => m.ci.high < TARGETS.catchRate) ? "below" : "not_shown";
  const result = modes.map((m) => `${pct(m.ci.p)} ${m.label}`).join(" · ");
  const detail = modes.map((m) => `${m.caught}/${m.planted} ${m.label} (95% CI ${formatInterval(m.ci)})`).join("; ");
  const reading =
    status === "met"
      ? "The interval clears the target."
      : status === "below"
        ? "Every interval is below the target."
        : `The ${modes.length > 1 ? "intervals span" : "interval spans"} the target, so it is not shown to be met.`;
  return { ...base, result, status, note: `${i.blind.name}, frozen first runs: ${detail}. ${reading}` };
}

function provenanceRow(i: TargetInputs): TargetRow {
  const { complete, total, sets } = i.provenance;
  return {
    id: "provenance",
    label: "Results showing source and owner",
    target: "100%",
    result: total ? pct(complete / total) : "—",
    status: total && complete === total ? "met" : total ? "below" : "not_measured",
    note: `${complete.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} verdicts across ${sets} test sets name a source (or state that none exists) and an owner.`,
    href: "/evaluate",
  };
}

/** Completed responses in the tool condition of the study (each has its server-recorded duration and an optional rating). */
const toolResponses = (study: StudySession[]) => study.flatMap((s) => s.responses.filter((r) => r.condition === "tool"));

function brandTellRow(i: TargetInputs): TargetRow {
  const base = { id: "brand_tell" as const, label: "Reviewers tell W from Courtyard", target: `≥ ${pct(TARGETS.blindTestAccuracy)}`, href: "/evaluate/blind" };
  const answered = i.study.flatMap((s) => (s.blind && s.blind.total > 0 ? [s.blind] : []));
  const correct = answered.reduce((n, b) => n + b.correct, 0);
  const total = answered.reduce((n, b) => n + b.total, 0);
  if (total) {
    const acc = correct / total;
    return { ...base, result: pct(acc), status: acc >= TARGETS.blindTestAccuracy ? "met" : "below", note: `${correct} of ${total} masked emails named correctly by ${plural(answered.length, "participant")} in the brand blind test.` };
  }
  const v = i.voiceProxy;
  const proxy = v
    ? ` Machine proxy only: at the ${v.floor.toFixed(1)} voice floor, ${v.ownPass} of ${v.n} development drafts score on-brand against their own brand's profile and ${v.otherPass} of ${v.n} against the other brand's.`
    : "";
  return { ...base, result: "Not measured yet", status: "not_measured", note: `Needs people: the blind test is built, and the human study is on hold.${proxy}` };
}

function reviewTimeRow(i: TargetInputs): TargetRow {
  const base = { id: "review_time" as const, label: "Time to review one email", target: `≤ ${TARGETS.reviewMinutes} min`, href: "/impact" };
  const rows = toolResponses(i.study).filter((r) => r.durationMs > 0);
  if (rows.length) {
    const minutes = rows.reduce((n, r) => n + r.durationMs, 0) / rows.length / 60000;
    return { ...base, result: `${minutes.toFixed(1)} min`, status: minutes <= TARGETS.reviewMinutes ? "met" : "below", note: `Mean of ${plural(rows.length, "timed review")} with ClaimCheck in the human study.` };
  }
  return { ...base, result: "Not measured yet", status: "not_measured", note: "Needs timed reviewers: the study records each review's duration, and it is on hold. The impact page estimates time under labelled assumptions; that is not a measurement." };
}

function usefulnessRow(i: TargetInputs): TargetRow {
  const base = { id: "usefulness" as const, label: "Reviewer usefulness rating", target: `≥ ${TARGETS.usefulness} / 5`, href: "/evaluate/study" };
  const ratings = toolResponses(i.study).flatMap((r) => (typeof r.usefulness === "number" ? [r.usefulness] : []));
  if (ratings.length) {
    const mean = ratings.reduce((n, x) => n + x, 0) / ratings.length;
    return { ...base, result: `${mean.toFixed(1)} / 5`, status: mean >= TARGETS.usefulness ? "met" : "below", note: `Mean of ${plural(ratings.length, "rating")} after reviews with ClaimCheck in the human study.` };
  }
  return { ...base, result: "Not measured yet", status: "not_measured", note: "Needs reviewers' ratings: the 1–5 rating follows each review in the study, which is on hold." };
}
