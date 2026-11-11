import type { Actual, Metrics } from "@/lib/eval/harness";
import { cn } from "@/lib/cn";

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

/** Catch rate by error type: one series, one hue, thin bars, value at the tip, 85% target as a labeled hairline. */
export function ByTypeBars({ rows, target }: { rows: Metrics["byErrorType"]; target: number }) {
  const sorted = [...rows].sort((a, b) => a.caught / a.total - b.caught / b.total || b.total - a.total);
  return (
    <figure className="min-w-0 overflow-x-auto">
      <div className="relative min-w-[360px]">
        <div className="pointer-events-none absolute inset-y-0 right-[84px] left-[160px] sm:right-[96px] sm:left-[200px]">
          <div className="absolute inset-y-0 w-px bg-ink-soft/50" style={{ left: `${target * 100}%` }} />
          <span className="absolute -top-5 -translate-x-1/2 text-[11px] whitespace-nowrap text-muted" style={{ left: `${target * 100}%` }}>
            {Math.round(target * 100)}% target
          </span>
        </div>
        <ul className="space-y-1.5 pt-5">
          {sorted.map((r) => {
            const rate = r.caught / r.total;
            return (
              <li key={r.errorType} className="group grid grid-cols-[160px_1fr_84px] sm:grid-cols-[200px_1fr_96px] items-center gap-0 text-xs" title={`${r.label}: ${r.caught}/${r.total} caught, ${r.correctVerdict}/${r.total} with the expected verdict`}>
                <span className="truncate pr-2 sm:pr-3 text-ink-soft">{r.label}</span>
                <span className="relative h-5 rounded-sm group-hover:bg-canvas">
                  <span className="absolute top-1/2 left-0 h-2.5 -translate-y-1/2 rounded-r-[4px] bg-accent" style={{ width: `${Math.max(rate * 100, 0.8)}%` }} />
                </span>
                <span className="pl-2 sm:pl-3 text-ink tabular-nums">
                  {pct(rate)} <span className="text-muted">({r.caught}/{r.total})</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <figcaption className="mt-3 text-[11px] text-muted">Share of planted mistakes caught (any non-PASS verdict on an overlapping claim). Hover a row for the stricter exact-verdict count.</figcaption>
    </figure>
  );
}

const COLS: Actual[] = ["PASS", "CLARIFY", "ESCALATE", "MISSED"];
// Light single-hue ramp so ink text always clears contrast in every cell.
const SHADES = ["bg-paper", "bg-canvas", "bg-accent-soft", "bg-accent-soft", "bg-accent-soft"];

/** Expected vs actual verdict. Single-hue sequential shading by row share; counts printed in each cell. */
export function ConfusionMatrix({ confusion }: { confusion: Metrics["confusion"] }) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[360px] text-sm">
        <caption className="sr-only">Expected verdict (rows) versus actual verdict (columns)</caption>
        <thead>
          <tr className="font-label border-y border-line bg-canvas text-xs text-muted">
            <th className="px-2 py-1.5 text-left font-medium">Expected ↓ / Actual →</th>
            {COLS.map((c) => (
              <th key={c} className="px-2 py-1.5 text-center font-medium">
                {c === "MISSED" ? "Not extracted" : c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(["PASS", "CLARIFY", "ESCALATE"] as const).map((row) => {
            const total = COLS.reduce((n, c) => n + confusion[row][c], 0);
            return (
              <tr key={row}>
                <th className="px-2 py-1 text-left text-xs font-medium text-ink-soft">
                  {row} <span className="font-normal text-muted">(n={total})</span>
                </th>
                {COLS.map((c) => {
                  const v = confusion[row][c];
                  const share = total ? v / total : 0;
                  const shade = SHADES[Math.min(SHADES.length - 1, Math.ceil(share * (SHADES.length - 1)))];
                  const diag = row === c;
                  return (
                    <td key={c} className="p-0.5">
                      <div
                        className={cn("rounded-md px-2 py-2 text-center tabular-nums", v ? shade : "bg-canvas", "text-ink", diag && "font-semibold", diag && "ring-2 ring-ink/70")}
                        title={`Expected ${row}, actual ${c}: ${v} (${pct(share)} of row)`}
                      >
                        {v}
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-muted">Rows: planted mistakes (expected CLARIFY / ESCALATE) and annotated correct claims (expected PASS). Outlined cells are exact agreement.</p>
    </div>
  );
}
