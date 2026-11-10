"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { DEFAULT_PERSONA_ID, getPersona, PERSONAS, type Persona, type PersonaKind } from "@/data/personas";
import { switchPersonaAction } from "@/app/actions/auth";

/** Primary pages in workflow order: write and check → owners answer → approved emails stay watched → governance → evidence. */
const links = [
  { href: "/", label: "Overview" },
  { href: "/review", label: "Review" },
  { href: "/queue", label: "Queue" },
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
    <div ref={ref} className="relative ml-auto xl:ml-0">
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

const KIND_DOT: Record<PersonaKind, string> = {
  marketer: "bg-blue-600",
  reviewer: "bg-purple-600",
  owner: "bg-amber-500",
  admin: "bg-rose-600",
};

function ActingAsMenu({ persona }: { persona?: Persona }) {
  const current = persona ?? getPersona(DEFAULT_PERSONA_ID);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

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

  const selectPersona = (id: string) => {
    if (id === current.id) {
      setOpen(false);
      return;
    }
    startTransition(async () => {
      try {
        await switchPersonaAction(id);
        router.refresh();
      } catch (error) {
        // Keep the current persona and a usable menu rather than falling through to the error boundary.
        console.error("Could not switch persona", error);
      } finally {
        setOpen(false);
      }
    });
  };

  const groups: Array<{ heading: string; kind: PersonaKind; list: typeof PERSONAS }> = [
    { heading: "Marketers", kind: "marketer", list: PERSONAS.filter((p) => p.kind === "marketer") },
    { heading: "Reviewer", kind: "reviewer", list: PERSONAS.filter((p) => p.kind === "reviewer") },
    { heading: "Owners", kind: "owner", list: PERSONAS.filter((p) => p.kind === "owner") },
    { heading: "Admin", kind: "admin", list: PERSONAS.filter((p) => p.kind === "admin") },
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
        disabled={pending}
        title={`Acting as: ${current.label} (${current.kind})`}
        className={cn(
          "flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1 text-xs transition-colors hover:bg-canvas",
          open && "border-line-strong bg-canvas ring-1 ring-line-strong",
        )}
      >
        <span className="sr-only">Acting as:</span>
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", KIND_DOT[current.kind])} />
        <span className="max-w-[92px] truncate font-semibold text-ink sm:max-w-[200px] xl:max-w-[196px]">{current.label}</span>
        <span className="sr-only">({current.kind})</span>
        <span aria-hidden className="text-muted">▾</span>
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 max-h-[85vh] w-80 overflow-y-auto rounded-xl border border-line bg-paper shadow-xl">
          <div className="p-1.5">
            {groups.map((g) => (
              <div key={g.heading} className="mb-2 last:mb-0">
                <div className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-muted uppercase">
                  <span aria-hidden className={cn("size-2 rounded-full", KIND_DOT[g.kind])} />
                  {g.heading}
                </div>
                <div className="space-y-0.5">
                  {g.list.map((p) => {
                    const active = p.id === current.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectPersona(p.id)}
                        className={cn(
                          "w-full rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-canvas",
                          active && "bg-canvas",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={cn("text-xs font-medium", active ? "font-semibold text-accent" : "text-ink")}>
                            {p.label}
                          </span>
                          {active && <span className="text-xs text-accent">✓</span>}
                        </div>
                        <div className="text-[11px] text-muted">{p.note}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-line bg-canvas/50 px-3 py-2 text-[11px] text-muted">
            Simulated sign-in for this demo — production uses SSO; no passwords here.
          </div>
        </div>
      )}
    </div>
  );
}

/** Primary links. Below xl they sit in their own horizontally scrolling row: keep the active link in view and fade the right edge while more links are hidden. */
function PrimaryLinks({ pathname }: { pathname: string }) {
  const navRef = useRef<HTMLElement>(null);
  const [moreRight, setMoreRight] = useState(false);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => setMoreRight(nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1);
    update();
    nav.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      nav.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  // On route change, scroll the row itself (never the page) so the active link is visible.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    const left = active.offsetLeft - nav.offsetLeft;
    const right = left + active.offsetWidth;
    if (left >= nav.scrollLeft && right <= nav.scrollLeft + nav.clientWidth) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nav.scrollTo({ left: Math.max(0, left - (nav.clientWidth - active.offsetWidth) / 2), behavior: reduce ? "auto" : "smooth" });
  }, [pathname]);

  return (
    <div className="relative order-last min-w-0 basis-full xl:order-none xl:flex-1 xl:basis-auto">
      <nav ref={navRef} aria-label="Main" className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {links.map((l) => {
          const active = isActive(pathname, l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-md px-2 py-1.5 text-sm whitespace-nowrap transition-colors",
                active ? "bg-ink text-white" : "text-ink-soft hover:bg-canvas hover:text-ink",
              )}
            >
              {l.label}
            </Link>
          );
        })}
      </nav>
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-paper to-transparent transition-opacity xl:hidden",
          moreRight ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

export function SiteNav({ mode, persona }: { mode: "mock" | "llm"; persona?: Persona }) {
  const pathname = usePathname();
  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6 xl:flex-nowrap xl:gap-x-2 xl:py-0">
        <Link href="/" className="flex shrink-0 items-baseline gap-2" aria-label="ClaimCheck home">
          <span className="text-lg font-bold tracking-tight text-ink">
            Claim<span className="text-accent">Check</span>
          </span>
        </Link>
        <PrimaryLinks pathname={pathname} />
        <MoreMenu pathname={pathname} />
        <ActingAsMenu persona={persona} />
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
          {mode === "mock" ? "Sample data" : "LLM mode"}
        </span>
      </div>
    </header>
  );
}
