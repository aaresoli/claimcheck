"use client";

import { useId, type RefObject } from "react";
import { formatWindow } from "@/lib/dates";
import type { DeskClaim, DeskSource, WhatIf, WindowName } from "@/lib/desk/engine";
import type { Scale } from "@/lib/desk/calendar";
import type { Verdict } from "@/lib/domain/schemas";
import { VerdictChip } from "@/components/verdict";
import { buttonClass } from "@/components/ui/button-class";
import { describeRun } from "./strips";
import { DeskRow, WindowBar } from "./ruler";

const WINDOW_LABEL: Record<WindowName, string> = { publish: "May be published", booking: "May be booked", stay: "Covers stays" };

export interface RecordActions {
  onEnd: (source: string, window: WindowName, end: string) => void;
  onAmount: (source: string, amount: number) => void;
  onRetire: (source: string, retired: boolean) => void;
}

/** The claim the reader picked: why it got its verdict, what to do about it, and its records on the desk's calendar. */
export function ClaimDetail({
  claim,
  verdict,
  scale,
  track,
  whatIf,
  onFix,
  onDragging,
  ...actions
}: {
  claim: DeskClaim;
  verdict: Verdict;
  scale: Scale;
  track: RefObject<HTMLDivElement | null>;
  whatIf?: WhatIf;
  onFix: (claim: DeskClaim) => void;
  onDragging: (on: boolean) => void;
} & RecordActions) {
  const { fix } = claim;
  const passes = claim.strip.filter((r) => r.verdict === "PASS");
  return (
    <section aria-label="The selected claim">
      <div className="relative z-3 bg-paper pt-5 pb-4">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <VerdictChip key={verdict} verdict={verdict} className="stamp-in mt-0.5" />
          <h2 className="min-w-0 flex-1 basis-60 font-heading text-lg leading-6 break-words text-ink">“{claim.text}”</h2>
        </div>
        <p className="mt-2 max-w-[75ch] text-sm leading-6 text-ink-soft">{claim.explanation}</p>
        {verdict !== "PASS" && (
          <p className="mt-1 max-w-[75ch] text-sm leading-6 text-ink-soft">
            {passes.length ? `It passes when sent ${passes.map((r) => describeRun(r).replace(/: passes$/, "")).join(" or ")}. ` : "It passes on no send date. "}
            Who can answer: {claim.owner}.
          </p>
        )}
        {fix.kind !== "none" && verdict !== "PASS" && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => onFix(claim)}>
              {fix.kind === "remove_sentence" ? "Remove the sentence" : fix.kind === "replace" ? "Use the approved wording" : "Swap the sentence"}
            </button>
            {fix.kind !== "remove_sentence" && <p className="min-w-0 flex-1 basis-60 text-[0.8125rem] leading-5 text-muted">“{fix.replacement}”</p>}
          </div>
        )}
      </div>
      {claim.sources.length > 0 && (
        <div className="space-y-4">
          {claim.sources.slice(0, 3).map((s) => (
            <RecordWindows key={s.id} source={s} withdrawn={Boolean(whatIf?.retired?.includes(s.id))} scale={scale} track={track} onDragging={onDragging} {...actions} />
          ))}
          <div className="relative z-3 bg-paper pt-1">
            <p className="max-w-[75ch] font-label text-xs leading-5 text-muted">
              Try it out: drag the end of a record’s dates, change an approved amount or withdraw the record, and see what happens to the email. The registry itself doesn’t change.
            </p>
          </div>
        </div>
      )}
      {claim.sources.length === 0 && <p className="relative z-3 bg-paper text-[0.8125rem] text-muted">No approved record speaks for this claim, on any date.</p>}
    </section>
  );
}

function RecordWindows({
  source: s,
  withdrawn,
  scale,
  track,
  onEnd,
  onAmount,
  onRetire,
  onDragging,
}: { source: DeskSource; withdrawn: boolean; scale: Scale; track: RefObject<HTMLDivElement | null>; onDragging: (on: boolean) => void } & RecordActions) {
  const amountId = useId();
  return (
    <div>
      <div className="relative z-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line bg-paper pt-3 pb-2">
        <p className="min-w-0 flex-1 basis-56 text-[0.8125rem] leading-5">
          <span className="font-medium text-ink">{s.title}</span>
          <span className="text-muted">
            {" "}
            {s.version}, kept by {s.owner}
          </span>
        </p>
        {s.amount && (
          <label htmlFor={amountId} className="flex items-center gap-2 font-label text-xs text-muted">
            Approved amount
            <input
              id={amountId}
              type="number"
              min={0}
              step={1}
              value={s.amount.value}
              onChange={(e) => Number.isFinite(e.target.valueAsNumber) && onAmount(s.id, Math.max(0, e.target.valueAsNumber))}
              className="h-8 w-20 rounded-md border border-control bg-paper px-2 text-sm text-ink tabular-nums max-sm:h-10"
            />
          </label>
        )}
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => onRetire(s.id, !withdrawn)}>
          {withdrawn ? "Put it back" : "Withdraw it"}
        </button>
      </div>
      <div className="space-y-1">
        {s.windows.map((w) => (
          <DeskRow
            key={w.name}
            trackClass="h-5"
            label={
              <p className="flex h-5 items-center gap-2 font-label text-xs whitespace-nowrap text-muted">
                {WINDOW_LABEL[w.name]}
                <span className="relative z-3 truncate bg-paper pr-1 sm:hidden">{formatWindow(w.window)}</span>
              </p>
            }
          >
            <WindowBar
              name={`${s.title}, ${WINDOW_LABEL[w.name].toLowerCase()}`}
              window={w.window}
              scale={scale}
              track={track}
              start={false}
              tone={withdrawn ? "withdrawn" : w.changed ? "changed" : "record"}
              onChange={(next) => onEnd(s.id, w.name, next.end)}
              onDragging={onDragging}
            />
          </DeskRow>
        ))}
      </div>
    </div>
  );
}
