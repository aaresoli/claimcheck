import Link from "next/link";

/** The team's designed review flow (from the deck), unchanged. */
const STEPS = [
  { n: 1, title: "Enter details", body: "Brand, hotel, region, send date, booking window, stay window." },
  { n: 2, title: "Pull approved sources", body: "Only sources that match this hotel, region and dates." },
  { n: 3, title: "Draft and split", body: "Write or paste the email; extract every price, offer, perk and hotel fact as a claim." },
  { n: 4, title: "Check every claim", body: "Approved source? Applies to this hotel? Valid on these dates?" },
];

/** What happens after the check: approval is a point in time, so authority is watched until the email is sent. */
const AFTER = [
  { n: 5, title: "A person decides", body: "Approval locks to the text's SHA-256 and is sealed into a tamper-evident audit trail.", href: "/review" },
  { n: 6, title: "Watched until sent", body: "Approved emails are re-checked as the registry changes; drift is flagged with what changed.", href: "/approved" },
  { n: 7, title: "Gated at send", body: "The email platform asks: is this exact text approved, and does it still hold today?", href: "/api-docs" },
];

export function FlowSteps() {
  return (
    <div className="space-y-3">
      <ol className="grid gap-3 md:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.n} className="relative rounded-xl border border-line bg-paper p-4">
            <span className="flex size-7 items-center justify-center rounded-full border-[1.5px] border-accent text-xs font-semibold text-accent tabular-nums">{s.n}</span>
            <p className="mt-3 font-heading text-sm text-ink">{s.title}</p>
            <p className="mt-1 text-sm leading-6 text-muted">{s.body}</p>
            {i < STEPS.length - 1 && (
              <span aria-hidden className="absolute top-1/2 -right-3 z-10 hidden -translate-y-1/2 text-line-strong md:block">
                ▶
              </span>
            )}
          </li>
        ))}
      </ol>
      <div className="rounded-xl border border-line bg-canvas p-3">
        <p className="mb-2 px-1 font-label text-xs text-ink-soft">…and authority is still checked after the review, until the email goes out:</p>
        <ol className="grid gap-3 md:grid-cols-3">
          {AFTER.map((s) => (
            <li key={s.n}>
              <Link href={s.href} className="flex h-full gap-3 rounded-lg bg-paper p-3 ring-1 ring-line transition-colors hover:ring-accent">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white tabular-nums">{s.n}</span>
                <span>
                  <span className="block font-heading text-sm text-ink">{s.title}</span>
                  <span className="block text-xs leading-5 text-muted">{s.body}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
