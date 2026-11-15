import { VerdictChip } from "@/components/verdict";

const ROWS = [
  { v: "PASS" as const, what: "Has a current, approved, in-scope source and the value matches.", eg: "A confirmed Courtyard November rate." },
  { v: "CLARIFY" as const, what: "Information is missing, expired or not yet valid — routed to that claim type's owner.", eg: "December rates not set yet." },
  { v: "ESCALATE" as const, what: "Sources conflict, the claim contradicts an approved source, or a legal rule applies — a person decides.", eg: "“Lowest price guaranteed” in the EU." },
];

export function VerdictLegend() {
  return (
    <ul className="grid border-y border-line-strong md:grid-cols-3 md:divide-x md:divide-line">
      {ROWS.map((r) => (
        <li key={r.v} className="border-b border-line py-4 last:border-b-0 md:border-b-0 md:px-5 md:first:pl-0 md:last:pr-0">
          <VerdictChip verdict={r.v} size="lg" />
          <p className="mt-3 text-sm leading-6 text-ink-soft">{r.what}</p>
          <p className="mt-2 font-label text-[0.8125rem] leading-5 text-ink-soft">e.g., {r.eg}</p>
        </li>
      ))}
    </ul>
  );
}
