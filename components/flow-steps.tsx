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
    <div className="space-y-4">
      <ol className="grid border-y border-line-strong md:grid-cols-4 md:divide-x md:divide-line">
        {STEPS.map((s) => (
          <li key={s.n} className="border-b border-line py-4 last:border-b-0 md:border-b-0 md:px-5 md:first:pl-0 md:last:pr-0">
            <span className="flex size-7 items-center justify-center rounded-full border-[1.5px] border-accent text-xs font-semibold text-accent tabular-nums">{s.n}</span>
            <p className="mt-3 font-heading text-base text-ink">{s.title}</p>
            <p className="mt-1 text-sm leading-6 text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>
      <div className="rounded-lg bg-canvas px-4 py-3">
        <p className="mb-3 font-label text-[0.8125rem] text-ink-soft">…and authority is still checked after the review, until the email goes out:</p>
        <ol className="grid gap-x-6 gap-y-3 md:grid-cols-3">
          {AFTER.map((s) => (
            <li key={s.n}>
              <Link href={s.href} className="group flex gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-accent text-xs font-semibold text-accent tabular-nums">{s.n}</span>
                <span>
                  <span className="block font-heading text-[0.9375rem] text-ink underline-offset-2 group-hover:text-accent group-hover:underline">{s.title}</span>
                  <span className="mt-0.5 block text-sm leading-6 text-ink-soft">{s.body}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
