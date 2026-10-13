const STEPS = [
  { n: 1, title: "Enter details", body: "Brand, hotel, region, send date, booking window, stay window." },
  { n: 2, title: "Pull approved sources", body: "Only sources that match this hotel, region and dates." },
  { n: 3, title: "Draft and split", body: "Write or paste the email; extract every price, offer, perk and hotel fact as a claim." },
  { n: 4, title: "Check every claim", body: "Approved source? Applies to this hotel? Valid on these dates?" },
];

export function FlowSteps() {
  return (
    <ol className="grid gap-3 md:grid-cols-4">
      {STEPS.map((s, i) => (
        <li key={s.n} className="relative rounded-xl border border-line bg-paper p-4">
          <span className="flex size-7 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white">{s.n}</span>
          <p className="mt-3 text-sm font-semibold text-ink">{s.title}</p>
          <p className="mt-1 text-sm leading-6 text-muted">{s.body}</p>
          {i < STEPS.length - 1 && (
            <span aria-hidden className="absolute top-1/2 -right-3 z-10 hidden -translate-y-1/2 text-line-strong md:block">
              ▶
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
