import { cn } from "@/lib/cn";
import type { Step } from "./state";

const STEPS: Array<{ n: Step; label: string; hint: string }> = [
  { n: 1, label: "Campaign", hint: "Brand, hotel, dates" },
  { n: 2, label: "Sources", hint: "Approved & in scope" },
  { n: 3, label: "Draft", hint: "Generate or paste" },
  { n: 4, label: "Check", hint: "Every claim verified" },
  { n: 5, label: "Approve", hint: "Human decision" },
];

export function Stepper({ step, reachable, onGo }: { step: Step; reachable: (s: Step) => boolean; onGo: (s: Step) => void }) {
  return (
    <nav aria-label="Review steps" className="mb-6">
      <ol className="grid grid-cols-5 gap-2">
        {STEPS.map((s) => {
          const active = s.n === step;
          const done = s.n < step;
          const can = reachable(s.n);
          return (
            <li key={s.n}>
              <button
                type="button"
                disabled={!can}
                onClick={() => onGo(s.n)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "group flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
                  active ? "border-ink bg-ink text-white" : "border-line bg-paper hover:border-line-strong",
                  !can && "cursor-not-allowed opacity-50 hover:border-line",
                )}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    active ? "bg-white text-ink" : done ? "bg-pass text-white" : "bg-canvas text-ink-soft ring-1 ring-line-strong",
                  )}
                >
                  {done ? "✓" : s.n}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{s.label}</span>
                  <span className={cn("hidden truncate text-xs md:block", active ? "text-white/70" : "text-muted")}>{s.hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
