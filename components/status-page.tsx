import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * One treatment for the pages outside the normal flow (sign-in, not found, error): left-aligned, the same title size and
 * face as PageHeader, no card around the whole thing. Put one primary button in `children`.
 */
export function StatusPage({
  kicker,
  kickerTone = "accent",
  title,
  description,
  children,
  role,
}: {
  kicker?: string;
  kickerTone?: "accent" | "escalate";
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  role?: string;
}) {
  return (
    <div className="max-w-xl py-4 sm:py-8" role={role}>
      {kicker && <p className={cn("mb-1.5 font-label text-sm", kickerTone === "escalate" ? "text-escalate" : "text-accent")}>{kicker}</p>}
      <h1 className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">{title}</h1>
      {description && <div className="mt-3 max-w-[70ch] text-[0.9375rem] leading-6 text-ink-soft">{description}</div>}
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
