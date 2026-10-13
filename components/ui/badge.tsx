import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "accent" | "pass" | "clarify" | "escalate" | "w" | "cy";

const tones: Record<Tone, string> = {
  neutral: "bg-canvas text-ink-soft ring-line-strong",
  accent: "bg-accent-soft text-accent ring-accent/30",
  pass: "bg-pass-soft text-pass ring-pass-line",
  clarify: "bg-clarify-soft text-clarify ring-clarify-line",
  escalate: "bg-escalate-soft text-escalate ring-escalate-line",
  w: "bg-brand-w-soft text-brand-w ring-brand-w/30",
  cy: "bg-brand-cy-soft text-brand-cy ring-brand-cy/30",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
