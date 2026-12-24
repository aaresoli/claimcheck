import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { comparisonOutcome, measure, PENDING, type Comparison, type Outcome, type Range } from "@/lib/model-card";

const pct = (x: number) => `${x.toFixed(1)}%`;
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}`;

const OUTCOME: Record<Outcome, { label: string; tone: "neutral" | "pass" | "escalate" }> = {
  pending: { label: "Pending", tone: "neutral" },
  better: { label: "Better", tone: "pass" },
  worse: { label: "Worse", tone: "escalate" },
  unclear: { label: "No clear difference", tone: "neutral" },
};

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  return <Badge tone={OUTCOME[outcome].tone}>{OUTCOME[outcome].label}</Badge>;
}

/** The three columns every lane and the axis share, so the dots sit over the axis at any width. */
const LANE = "grid grid-cols-[4.75rem_minmax(0,1fr)_4rem] items-center gap-x-3 sm:grid-cols-[4.75rem_minmax(0,1fr)_9.5rem]";

/** One model on the 0 to 100% scale: a dot for the result, a line for its 95% range. Hollow is stock, filled is fine-tuned. */
function Lane({ name, value, range, filled }: { name: string; value: number; range: Range; filled?: boolean }) {
  return (
    <div className={cn(LANE, "h-11 text-sm sm:h-8")} title={`${name}: ${pct(value)}, 95% range ${range[0].toFixed(1)} to ${pct(range[1])}`}>
      <dt className="text-ink">{name}</dt>
      <dd aria-hidden className="relative h-full">
        {[0, 25, 50, 75, 100].map((t) => (
          <span key={t} className="absolute inset-y-0 w-px bg-line" style={{ left: `${t}%` }} />
        ))}
        <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-accent" style={{ left: `${range[0]}%`, width: `${range[1] - range[0]}%` }} />
        <span className={cn("absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-accent", filled ? "bg-accent" : "bg-paper")} style={{ left: `${value}%` }} />
      </dd>
      <dd className="text-ink tabular-nums">
        <span className="font-semibold">{pct(value)}</span> <span className="block text-xs leading-4 whitespace-nowrap text-ink-soft sm:inline sm:text-sm">{range[0].toFixed(1)}–{range[1].toFixed(1)}</span>
      </dd>
    </div>
  );
}

function ScaleAxis() {
  return (
    <div aria-hidden className={cn(LANE, "font-label text-xs text-muted")}>
      <span />
      <span className="flex justify-between [&>*]:w-0 [&>*]:whitespace-nowrap">
        <span>0</span>
        <span className="flex justify-center">50</span>
        <span className="flex justify-end">100%</span>
      </span>
    </div>
  );
}

/** One test: what was asked, both models on one scale, and what the change shows. A pending test has nothing to plot. */
export function ComparisonRow({ comparison: c }: { comparison: Comparison }) {
  const r = c.result === PENDING ? null : c.result;
  const m = r && measure(r);
  return (
    <li className="py-5 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4 className="font-heading text-base text-ink">{c.test}</h4>
        <OutcomeBadge outcome={comparisonOutcome(c)} />
      </div>
      <p className="mt-0.5 max-w-[70ch] text-sm leading-6 text-ink-soft">
        {c.detail}
        {r && <> {r.claims} claims.</>}
      </p>
      {r && m && (
        <>
          <dl className="mt-3">
            <Lane name="Stock" value={m.stock} range={r.stock.range} />
            <Lane name="Fine-tuned" value={m.tuned} range={r.tuned.range} filled />
          </dl>
          <ScaleAxis />
          <p className="mt-2 text-sm leading-6 text-ink-soft tabular-nums">
            <span className="text-ink">
              Change {signed(m.change)} points, 95% range {signed(r.changeRange[0])} to {signed(r.changeRange[1])}.
            </span>
            {r.wrongAccepted && (
              <>
                {" "}
                Wrong claims accepted as right: {r.wrongAccepted.stock} of {r.wrongAccepted.of} by the stock model, {r.wrongAccepted.tuned} by the fine-tuned one.
              </>
            )}
          </p>
        </>
      )}
    </li>
  );
}
