import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AuthorityMapTable, OwnerRoutingTable } from "@/components/authority-tables";
import { inventory } from "@/data/inventory";
import { owners } from "@/data/owners";
import { sources } from "@/data/sources";
import { inventoryRecordCounts } from "@/lib/sme/pack";
import type { InventoryLevel } from "@/lib/domain/schemas";

export const metadata: Metadata = { title: "Data sources" };

const LEVELS: Array<{ level: InventoryLevel; title: string; blurb: string }> = [
  { level: "enterprise", title: "Enterprise level", blurb: "Set once for the whole company or a brand, and shared by every hotel." },
  { level: "property", title: "Property level", blurb: "Specific to one hotel — and, at franchised hotels, usually owned by the owner's staff." },
  { level: "governance", title: "Governance", blurb: "Who answers which question, how fast, and where it goes next." },
];

export default function DataSourcesPage() {
  const counts = inventoryRecordCounts();
  return (
    <>
      <PageHeader
        eyebrow="Data sources"
        title="What ClaimCheck needs to know — and why each source matters"
        description={
          <>
            Every record in the authority registry links to one entry below. Each entry says what goes wrong without it — usually, the model fills the gap by inventing something —
            what it would be in production, and what our sample data is modeled on. All values are sample data modeled on public information; role names only.
          </>
        }
        actions={
          <>
            <a className={buttonClass("primary")} href="/api/sme-pack?format=md" download>
              Export SME briefing pack (Markdown)
            </a>
            <a className={buttonClass("secondary")} href="/api/sme-pack?format=csv" download>
              Inventory (CSV)
            </a>
          </>
        }
      />

      <p className="-mt-4 mb-8 max-w-3xl text-sm text-muted">
        The briefing pack contains the situation → complication → question framing, this inventory with its reasons, the content authority map, the ownership index and ten
        open questions for a data-governance expert.
      </p>

      <div className="space-y-10">
        {LEVELS.map(({ level, title, blurb }) => (
          <section key={level} aria-labelledby={`level-${level}`}>
            <div className="mb-3 flex flex-wrap items-baseline gap-3 border-b border-line pb-2">
              <h2 id={`level-${level}`} className="text-lg font-semibold text-ink">
                {title}
              </h2>
              <p className="text-sm text-muted">{blurb}</p>
            </div>
            <ul className="grid gap-4 lg:grid-cols-2">
              {inventory
                .filter((e) => e.level === level)
                .map((e) => (
                  <li key={e.id} id={e.id} className="flex flex-col rounded-xl border border-line bg-paper p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-ink">{e.name}</h3>
                      <span className="text-xs text-muted">
                        {counts.get(e.id) ?? 0} record{counts.get(e.id) === 1 ? "" : "s"}
                        {sources.some((s) => s.inventoryId === e.id) && (
                          <>
                            {" · "}
                            <Link href={`/sources?inventory=${e.id}`} className="text-accent hover:underline">
                              view in registry →
                            </Link>
                          </>
                        )}
                        {e.id === "INV-PAST-EMAILS" && (
                          <>
                            {" · "}
                            <Link href="/brand" className="text-accent hover:underline">
                              view examples →
                            </Link>
                          </>
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {e.ownerRole} · {e.scope} · refreshed {e.refreshCadence.charAt(0).toLowerCase() + e.refreshCadence.slice(1)}
                    </p>
                    <p className="mt-3 rounded-lg bg-clarify-soft px-3 py-2 text-sm leading-6 text-ink ring-1 ring-clarify-line">
                      <span className="font-semibold">Why it&apos;s needed: </span>
                      {e.whyNeeded}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {e.backs.map((b) => (
                        <Badge key={b} tone="neutral">
                          {b}
                        </Badge>
                      ))}
                    </div>
                    <dl className="mt-3 grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 text-xs">
                      <dt className="text-muted">In production</dt>
                      <dd className="text-ink-soft">{e.productionAnalog}</dd>
                      <dt className="text-muted">Sample modeled on</dt>
                      <dd className="text-ink-soft">{e.publicBasis}</dd>
                    </dl>
                  </li>
                ))}
            </ul>
          </section>
        ))}

        <section aria-labelledby="authority-h">
          <h2 id="authority-h" className="mb-1 text-lg font-semibold text-ink">
            Content authority map
          </h2>
          <p className="mb-3 text-sm text-muted">Which source has the final word for each kind of content — evaluated in this order, legal first.</p>
          <AuthorityMapTable />
        </section>

        <section aria-labelledby="ownership-h">
          <h2 id="ownership-h" className="mb-1 text-lg font-semibold text-ink">
            Ownership index
          </h2>
          <p className="mb-3 text-sm text-muted">
            Every CLARIFY and ESCALATE is routed here. Response times, helplines and FAQ links are sample values; the FAQ pages live in the approved link repository.
          </p>
          <OwnerRoutingTable />
          <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-paper">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-line bg-canvas text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Owner role</th>
                  <th className="px-4 py-2 font-medium">Response SLA</th>
                  <th className="px-4 py-2 font-medium">Escalates to</th>
                  <th className="px-4 py-2 font-medium">Helpline (sample)</th>
                  <th className="px-4 py-2 font-medium">FAQ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {owners.map((o) => {
                  const faq = sources.find((s) => s.id === o.faqLinkId);
                  return (
                    <tr key={o.id}>
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-ink">{o.role}</span>
                        <span className="block text-xs text-muted">{o.team}</span>
                      </td>
                      <td className="px-4 py-2.5 text-ink-soft">{o.slaHours} business hours</td>
                      <td className="px-4 py-2.5 text-ink-soft">{o.escalatesTo}</td>
                      <td className="px-4 py-2.5 text-ink-soft tabular-nums">{o.helpline}</td>
                      <td className="px-4 py-2.5 text-xs">{faq?.claimType === "link" ? <span className="text-ink-soft">{faq.value.url}</span> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
