"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** Primary pages in workflow order: write and check → owners answer → approved emails stay watched → governance → evidence. */
const links = [
  { href: "/", label: "Overview" },
  { href: "/review", label: "Review" },
  { href: "/inbox", label: "Owner inbox" },
  { href: "/approved", label: "Approved" },
  { href: "/sources", label: "Registry" },
  { href: "/data-sources", label: "Data sources" },
  { href: "/evaluate", label: "Evaluate" },
];

/** Explanatory pages. */
const more = [
  { href: "/rollout", label: "Rollout check", note: "One email, every hotel: see where the same words pass and where they don't" },
  { href: "/how-it-works", label: "How it works", note: "Architecture, decision table, authority map" },
  { href: "/brand", label: "Brand voice & fidelity", note: "Definitions and the two voice profiles" },
  { href: "/why", label: "Why it matters", note: "The public cases behind the risk" },
  { href: "/research", label: "Research notes", note: "Intervals, first runs, ablation, robustness, limits" },
  { href: "/api-docs", label: "Integration API", note: "Pre-send gate for email platforms (dry-run JSON API)" },
];

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

function MoreMenu({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const active = more.some((m) => isActive(pathname, m.href));
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
        className={cn("rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors", active ? "bg-ink text-white" : "text-ink-soft hover:bg-canvas hover:text-ink")}
      >
        More <span aria-hidden>▾</span>
      </button>
      {open && (
        <ul className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-line bg-paper p-1.5 shadow-lg">
          {more.map((m) => (
            <li key={m.href}>
              <Link
                href={m.href}
                onClick={() => setOpen(false)}
                aria-current={isActive(pathname, m.href) ? "page" : undefined}
                className={cn("block rounded-lg px-3 py-2 hover:bg-canvas", isActive(pathname, m.href) && "bg-canvas")}
              >
                <span className="block text-sm font-medium text-ink">{m.label}</span>
                <span className="block text-[11px] text-muted">{m.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SiteNav({ mode }: { mode: "mock" | "llm" }) {
  const pathname = usePathname();
  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-baseline gap-2" aria-label="ClaimCheck home">
          <span className="text-lg font-bold tracking-tight text-ink">
            Claim<span className="text-accent">Check</span>
          </span>
          <span className="hidden text-xs text-muted xl:inline">POC</span>
        </Link>
        <nav aria-label="Main" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
          {links.map((l) => {
            const active = isActive(pathname, l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors",
                  active ? "bg-ink text-white" : "text-ink-soft hover:bg-canvas hover:text-ink",
                )}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
        <MoreMenu pathname={pathname} />
        <span
          title={
            mode === "mock"
              ? "No LLM configured (ANTHROPIC_API_KEY or CLAIMCHECK_LLM=ollama): drafting and extraction use the deterministic implementation. The verifier is always deterministic."
              : "LLM assists drafting, an extra extraction pass and voice scoring. The verifier is always deterministic."
          }
          className={cn(
            "hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset sm:inline-flex",
            mode === "mock" ? "bg-canvas text-ink-soft ring-line-strong" : "bg-accent-soft text-accent ring-accent/30",
          )}
        >
          {mode === "mock" ? "Mock mode" : "LLM mode"}
        </span>
      </div>
    </header>
  );
}
