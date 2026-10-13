import type { Verdict } from "@/lib/domain/schemas";
import { VERDICT_LABEL } from "@/lib/domain/labels";
import { cn } from "@/lib/cn";

export const VERDICT_STYLE: Record<Verdict, { chip: string; mark: string; dot: string; ring: string; text: string }> = {
  PASS: {
    chip: "bg-pass-soft text-pass ring-pass-line",
    mark: "decoration-pass/60 decoration-dotted hover:bg-pass-soft",
    dot: "bg-pass",
    ring: "ring-pass",
    text: "text-pass",
  },
  CLARIFY: {
    chip: "bg-clarify-soft text-clarify ring-clarify-line",
    mark: "bg-clarify-soft decoration-clarify hover:bg-amber-100",
    dot: "bg-clarify",
    ring: "ring-clarify",
    text: "text-clarify",
  },
  ESCALATE: {
    chip: "bg-escalate-soft text-escalate ring-escalate-line",
    mark: "bg-escalate-soft decoration-escalate hover:bg-rose-100",
    dot: "bg-escalate",
    ring: "ring-escalate",
    text: "text-escalate",
  },
};

const ICON: Record<Verdict, string> = { PASS: "✓", CLARIFY: "?", ESCALATE: "!" };

export function VerdictChip({ verdict, size = "md", className }: { verdict: Verdict; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-semibold tracking-wide uppercase ring-1 ring-inset",
        size === "sm" && "px-1.5 py-0.5 text-[10px]",
        size === "md" && "px-2 py-0.5 text-[11px]",
        size === "lg" && "px-3 py-1 text-xs",
        VERDICT_STYLE[verdict].chip,
        className,
      )}
    >
      <span aria-hidden className="font-bold">
        {ICON[verdict]}
      </span>
      {VERDICT_LABEL[verdict]}
    </span>
  );
}
