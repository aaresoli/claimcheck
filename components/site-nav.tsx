"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const links = [
  { href: "/", label: "Overview" },
  { href: "/review", label: "Review" },
  { href: "/sources", label: "Sources" },
  { href: "/inbox", label: "Owner inbox" },
  { href: "/data-sources", label: "Data sources" },
  { href: "/brand", label: "Brand" },
  { href: "/evaluate", label: "Evaluate" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/why", label: "Why" },
];

export function SiteNav({ mode }: { mode: "mock" | "llm" }) {
  const pathname = usePathname();
  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-baseline gap-2" aria-label="ClaimCheck home">
          <span className="text-lg font-bold tracking-tight text-ink">
            Claim<span className="text-accent">Check</span>
          </span>
          <span className="hidden text-xs text-muted lg:inline">POC</span>
        </Link>
        <nav aria-label="Main" className="flex flex-1 items-center gap-1 overflow-x-auto">
          {links.map((l) => {
            const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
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
        <span
          title={
            mode === "mock"
              ? "No ANTHROPIC_API_KEY set: drafting and extraction use the deterministic implementation. The verifier is always deterministic."
              : "LLM assists drafting, an extra extraction pass and voice scoring. The verifier is always deterministic."
          }
          className={cn(
            "hidden rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset sm:inline-flex",
            mode === "mock" ? "bg-canvas text-ink-soft ring-line-strong" : "bg-accent-soft text-accent ring-accent/30",
          )}
        >
          {mode === "mock" ? "Mock mode" : "LLM mode"}
        </span>
      </div>
    </header>
  );
}
