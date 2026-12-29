import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatInterval, wilson } from "@/lib/eval/stats";
import type { LaterBlindSet } from "@/lib/model-card";

/** One square per labelled claim of the blind test, so the misses and false alarms are as visible as the rest. */
function Squares({ total, marked, base, mark, label }: { total: number; marked: number; base: string; mark: string; label: string }) {
  return (
    <div role="img" aria-label={label} className="flex max-w-xl flex-wrap gap-[3px]">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("size-2.5 rounded-[1px]", i < marked ? mark : base)} />
      ))}
    </div>
  );
}

function Result({ headline, children, k, n }: { headline: string; children: ReactNode; k: number; n: number }) {
  return (
    <div className="min-w-0">
      <h3 className="font-heading text-lg leading-6 text-ink">{headline}</h3>
      <p className="mt-1 mb-4 text-sm leading-6 text-ink-soft">
        {k} of {n}, or {Math.round((k / n) * 100)}%. The 95% interval is {formatInterval(wilson(k, n))}.
      </p>
      {children}
    </div>
  );
}

export interface BlindCounts {
  emails: number;
  caught: number;
  planted: number;
  flagged: number;
  correct: number;
  /** The blind set scored after this one (data/model-card.json), so neither result is read alone. */
  later: LaterBlindSet | null;
}

const percent = (k: number, n: number) => `${Math.round((100 * k) / n)}%`;

export function BlindResult({ emails, caught, planted, flagged, correct, later }: BlindCounts) {
  return (
    <section aria-labelledby="blind">
      <h2 id="blind" className="font-heading text-2xl text-ink">
        How often it’s right
      </h2>
      <p className="mt-2 max-w-[70ch] text-base leading-7 text-ink-soft">
        An AI model wrote {emails} emails from the registry, without seeing the checker, and planted {planted} mistakes in them. The emails were committed before the checker saw them, and scored once.
      </p>
      <div className="mt-7 grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Result headline="Planted mistakes caught" k={caught} n={planted}>
          <Squares total={planted} marked={planted - caught} base="bg-ink" mark="border-[1.5px] border-escalate" label={`${caught} of ${planted} planted mistakes caught, ${planted - caught} missed`} />
          <p className="mt-3 font-label text-xs text-muted">Each square is a mistake, caught if its claim was flagged at all. The {planted - caught} hollow ones got through.</p>
        </Result>
        <Result headline="True claims flagged anyway" k={flagged} n={correct}>
          <Squares total={correct} marked={flagged} base="bg-tint-line" mark="bg-mark-clarify" label={`${flagged} of ${correct} true claims flagged by mistake`} />
          <p className="mt-3 font-label text-xs text-muted">Each square is a true claim. The {flagged} amber ones were sent to a person for nothing.</p>
        </Result>
      </div>
      <p className="mt-7 max-w-[70ch] text-base leading-7 text-ink-soft">
        {later ? (
          <>
            That is the rules alone. On {later.name}, scored later, the rules alone caught {later.rules.caught} of {later.rules.planted}. With a local model and a second reader, both off by default, {later.withReader.caught} of {later.withReader.planted} were caught, with {later.withReader.falseAlarms} of {later.withReader.correct} true claims flagged.
          </>
        ) : (
          "That is the rules alone."
        )}
      </p>
      <p className="mt-4 max-w-[70ch] text-base leading-7 text-ink-soft">
        So it sorts work for a reviewer and can’t replace one. The team’s goal is to catch 85%; the rules alone reached {percent(caught, planted)} here{later ? ` and ${percent(later.rules.caught, later.rules.planted)} on ${later.name}` : ""}. {later ? "Both sets are" : "The set is"} small, synthetic and written by AI models that also helped build the checker.
      </p>
    </section>
  );
}
