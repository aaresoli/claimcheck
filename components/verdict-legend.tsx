import { VerdictChip } from "@/components/verdict";

const ROWS = [
  { v: "PASS" as const, what: "Has a current, approved, in-scope source and the value matches.", eg: "A confirmed Courtyard November rate." },
  { v: "CLARIFY" as const, what: "Information is missing, expired or not yet valid — routed to that claim type's owner.", eg: "December rates not set yet." },
  { v: "ESCALATE" as const, what: "Sources conflict, the claim contradicts an approved source, or a legal rule applies — a person decides.", eg: "“Lowest price guaranteed” in the EU." },
];

export function VerdictLegend() {
  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {ROWS.map((r) => (
        <li key={r.v} className="rounded-xl border border-line bg-paper p-4">
          <VerdictChip verdict={r.v} size="lg" />
          <p className="mt-3 text-sm text-ink">{r.what}</p>
          <p className="mt-2 border-t border-line pt-2 font-label text-xs text-muted">e.g., {r.eg}</p>
        </li>
      ))}
    </ul>
  );
}
