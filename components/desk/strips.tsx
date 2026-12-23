"use client";

import { memo, type ReactNode } from "react";
import { formatApprovedDate, formatDay } from "@/lib/dates";
import type { ReasonCode, Verdict } from "@/lib/domain/schemas";
import { REASON_LABEL, VERDICT_LABEL } from "@/lib/domain/labels";
import type { DeskClaim, DeskRun } from "@/lib/desk/engine";
import type { Scale } from "@/lib/desk/calendar";
import { cn } from "@/lib/cn";
import { DeskRow } from "./ruler";

const STAMP: Record<Verdict, { sign: string; look: string }> = {
  PASS: { sign: "✓", look: "bg-pass-soft/60 text-pass ring-pass" },
  CLARIFY: { sign: "?", look: "bg-clarify-soft/60 text-clarify ring-clarify" },
  ESCALATE: { sign: "!", look: "bg-escalate-soft/60 text-escalate ring-escalate" },
};

/** The verdict stamp cut down to its sign, for a row of the desk. A new verdict lands as a new stamp. */
export function StampSign({ verdict, order = 0 }: { verdict: Verdict; order?: number }) {
  return (
    <span
      key={verdict}
      style={{ "--stamp-i": Math.min(order, 8) * 0.5 } as React.CSSProperties}
      className={cn("stamp-in inline-flex size-[1.125rem] shrink-0 items-center justify-center rounded-[3px] text-xs leading-none font-bold ring-[1.5px] ring-inset", STAMP[verdict].look)}
    >
      <span aria-hidden>{STAMP[verdict].sign}</span>
      <span className="sr-only">{VERDICT_LABEL[verdict]}: </span>
    </span>
  );
}

/** The worse the verdict, the heavier the line: a clean email is a set of hairlines, and trouble is thick in any light. */
const LINE: Record<Verdict, string> = { PASS: "h-[3px] bg-mark-pass", CLARIFY: "h-2.5 bg-mark-clarify", ESCALATE: "h-4 bg-mark-escalate" };

export const describeRun = (r: { start: string; end: string; verdict: Verdict; reason: ReasonCode }) =>
  `${r.start === r.end ? formatApprovedDate(r.start) : `${formatApprovedDate(r.start)} – ${formatApprovedDate(r.end)}`}: ${r.verdict === "PASS" ? "passes" : REASON_LABEL[r.reason].toLowerCase()}`;

/** Runs with one verdict but different reasons are one stretch of line. */
function stretches(strip: DeskRun[]): DeskRun[] {
  const out: DeskRun[] = [];
  for (const r of strip) {
    const last = out.at(-1);
    if (last && last.verdict === r.verdict) last.end = r.end;
    else out.push({ ...r });
  }
  return out;
}

export const ClaimStrip = memo(function ClaimStrip({
  claim,
  verdict,
  scale,
  order,
  selected,
  onSelect,
}: {
  claim: DeskClaim;
  /** The verdict on the send date the hairline stands on. */
  verdict: Verdict;
  scale: Scale;
  order: number;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <DeskRow
      className={cn("border-b border-line", selected && "bg-accent-soft")}
      trackClass="h-7 max-sm:-mt-2"
      label={
        <button
          type="button"
          aria-pressed={selected}
          onClick={() => onSelect(claim.id)}
          className="flex h-8 w-full min-w-0 items-center gap-2 text-left text-[0.8125rem] text-ink hover:underline hover:underline-offset-4 max-sm:h-10 max-sm:text-sm"
        >
          <StampSign key={verdict} verdict={verdict} order={order} />
          <span className={cn("truncate max-sm:relative max-sm:z-3 max-sm:pr-1", selected ? "bg-accent-soft font-medium" : "bg-paper")}>{claim.text.replace(/^https?:\/\/(www\.)?/, "")}</span>
        </button>
      }
    >
      <div data-claim={claim.id} className="absolute inset-0">
        {stretches(claim.strip).map((r) => (
          <span
            key={r.start}
            className={cn("absolute top-1/2 -translate-y-1/2 rounded-[1px] border-r-2 border-paper", LINE[r.verdict], selected && "border-accent-soft")}
            style={{ left: `${scale.left(r.start)}%`, width: `${scale.right(r.end) - scale.left(r.start)}%` }}
          />
        ))}
      </div>
    </DeskRow>
  );
});

/** The strips' key: line weight and colour say the same thing. */
export function StripKey() {
  const item = (v: Verdict, text: ReactNode) => (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn("inline-block w-5 rounded-[1px]", LINE[v])} />
      {text}
    </span>
  );
  return (
    <p className="flex flex-wrap gap-x-5 gap-y-1 font-label text-xs text-muted">
      {item("PASS", "Passes if sent that day")}
      {item("CLARIFY", "Needs an answer first")}
      {item("ESCALATE", "Must not go out")}
    </p>
  );
}

/** The same strips as a table, for reading rather than looking. */
export function StripTable({ claims, date }: { claims: DeskClaim[]; date: string }) {
  return (
    <details className="text-[0.8125rem]">
      <summary className="cursor-pointer py-2 font-label text-muted hover:text-ink">Show the strips as a table</summary>
      <div className="overflow-x-auto pb-2">
        <table className="w-full min-w-[34rem] text-left">
          <caption className="sr-only">Every claim, its verdict on the send date, and its verdict on every other send date</caption>
          <thead className="border-b border-line-strong text-xs text-muted">
            <tr>
              <th scope="col" className="py-1.5 pr-4 font-medium">Claim</th>
              <th scope="col" className="py-1.5 pr-4 font-medium">{formatDay(date)}</th>
              <th scope="col" className="py-1.5 font-medium">By send date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line align-top">
            {claims.map((c) => (
              <tr key={c.id}>
                <td className="py-1.5 pr-4 break-words">{c.text}</td>
                <td className="py-1.5 pr-4 whitespace-nowrap">{VERDICT_LABEL[c.strip.find((r) => r.start <= date && date <= r.end)?.verdict ?? c.verdict]}</td>
                <td className="py-1.5 text-ink-soft">{c.strip.map((r) => <div key={r.start}>{describeRun(r)}</div>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
