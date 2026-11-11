import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
      <div className="max-w-3xl">
        {eyebrow && <p className="mb-1.5 font-label text-sm text-accent">{eyebrow}</p>}
        <h1 className="font-display text-[1.75rem] leading-tight text-ink sm:text-[2.25rem]">{title}</h1>
        {description && <div className="mt-3 text-[0.9375rem] leading-6 text-ink-soft">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
