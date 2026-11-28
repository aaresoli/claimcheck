import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { TargetRow, TargetStatus } from "@/lib/eval/targets";

const STATUS: Record<TargetStatus, { tone: "pass" | "clarify" | "escalate" | "neutral"; mark: string; text: string }> = {
  met: { tone: "pass", mark: "✓", text: "Met" },
  not_shown: { tone: "clarify", mark: "~", text: "Not shown to be met" },
  below: { tone: "escalate", mark: "✗", text: "Below target" },
  not_measured: { tone: "neutral", mark: "○", text: "Not measured yet" },
  out_of_scope: { tone: "neutral", mark: "–", text: "Out of scope" },
};

/** The five committed targets with their evidence and an honest status (lib/eval/targets.ts). */
export function TargetsScorecard({ rows }: { rows: TargetRow[] }) {
  return (
    <ol className="divide-y divide-line border-y border-line-strong">
      {rows.map((r) => {
        const s = STATUS[r.status];
        return (
          // A fixed badge column keeps the result column aligned from row to row.
          <li key={r.id} className="grid gap-x-8 gap-y-1.5 py-4 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_10.5rem] sm:items-baseline">
            <div className="min-w-0">
              <p className="font-heading text-[0.9375rem] leading-6 text-ink">{r.label}</p>
              <p className="font-label text-xs text-ink-soft">Target {r.target}</p>
            </div>
            {/* "Not measured yet" and "Out of scope" are the badge's job; repeating them as the result would say it twice. */}
            {r.status === "not_measured" || r.status === "out_of_scope" ? (
              <p aria-hidden className="hidden text-sm leading-6 text-ink-soft sm:block">
                —
              </p>
            ) : (
              <p className="min-w-0 text-sm tabular-nums leading-6 text-ink">{r.result}</p>
            )}
            <p className="sm:justify-self-end">
              <Badge tone={s.tone}>
                <span aria-hidden>{s.mark}</span> {s.text}
              </Badge>
            </p>
            <p className="max-w-[90ch] text-[0.8125rem] leading-5 text-ink-soft sm:col-span-3">
              {r.note}{" "}
              <Link href={r.href} className="font-medium whitespace-nowrap text-accent hover:underline">
                {r.linkLabel ?? "Evidence"}
              </Link>
            </p>
          </li>
        );
      })}
    </ol>
  );
}
