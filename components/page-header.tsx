import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The page title block. The title takes the full width; actions sit to the right of the description from lg up and
 * wrap under it below that. `rule` draws the
 * rule under the header; pass `rule={false}` when the block that follows starts with its own rule (a FigureRow, a ruled
 * bar), so there is one rule between them, not two.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  rule = true,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  rule?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("mb-8", rule && "border-b border-line pb-6", className)}>
      {eyebrow && <p className="mb-1.5 font-label text-sm text-accent">{eyebrow}</p>}
      <h1 className="max-w-5xl font-display text-[1.75rem] leading-tight text-balance text-ink sm:text-[2.25rem]">{title}</h1>
      {(description || actions) && (
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
          {description && <div className="max-w-[70ch] min-w-0 text-[0.9375rem] leading-6 text-ink-soft">{description}</div>}
          {actions && <div className="flex flex-wrap gap-2 lg:ml-auto lg:shrink-0 lg:justify-end">{actions}</div>}
        </div>
      )}
    </div>
  );
}
