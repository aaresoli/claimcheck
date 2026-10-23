import { owners, OWNER_ROUTING } from "@/data/owners";
import { sources } from "@/data/sources";
import { inventoryById } from "@/data/inventory";
import { properties } from "@/data/properties";
import { AUTHORITY_MAP } from "@/lib/authority/map";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import { ClaimType, Region, type SourceOf } from "@/lib/domain/schemas";
import { ProvenanceBadge } from "@/components/badges";

const role = (id: string) => owners.find((o) => o.id === id)?.role ?? id;
const th = "px-4 py-2 font-medium";
const td = "px-4 py-2.5 align-top";

/** Content authority map (F8): who has the final word for each content category. */
export function AuthorityMapTable() {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-paper">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-b border-line bg-canvas text-left text-xs text-muted">
          <tr>
            <th className={th}>Order</th>
            <th className={th}>Content category</th>
            <th className={th}>Authority</th>
            <th className={th}>Backed by</th>
            <th className={th}>Changed only through</th>
            <th className={th}>Rule</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {[...AUTHORITY_MAP].sort((a, b) => a.precedence - b.precedence).map((r) => (
            <tr key={r.category}>
              <td className={`${td} text-muted tabular-nums`}>{r.precedence + 1}</td>
              <td className={`${td} font-medium text-ink`}>{r.label}</td>
              <td className={td}>
                <span className="font-medium text-ink">{r.authorityLabel}</span>
                <span className="block text-xs text-muted">{r.direction}</span>
              </td>
              <td className={`${td} text-xs text-ink-soft`}>{r.backedBy.map((id) => inventoryById.get(id)?.name ?? id).join(", ")}</td>
              <td className={`${td} text-xs text-ink-soft`}>{r.modifiedBy.length ? r.modifiedBy.map((id) => inventoryById.get(id)?.name ?? id).join(", ") : "—"}</td>
              <td className={`${td} text-xs leading-5 text-ink-soft`}>{r.rule}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function rulesFor(region: Region): Array<SourceOf<"legal_rule">> {
  return sources.filter((s): s is SourceOf<"legal_rule"> => s.claimType === "legal_rule" && (s.scope.regions.length === 0 || s.scope.regions.includes(region)));
}

/** Regional legal rule sets (F11): the campaign's region tag selects one, and it is evaluated first. */
export function RegionalRuleSets() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {Region.options.map((region) => (
        <div key={region} className="rounded-xl border border-line bg-paper p-4">
          <p className="text-sm font-semibold text-ink">Region tag {region}</p>
          <ul className="mt-2 space-y-2">
            {rulesFor(region).map((s) => (
              <li key={s.id} className="text-xs leading-5 text-ink-soft">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-ink">{s.title}</span>
                  <ProvenanceBadge provenance={s.provenance} />
                </span>
                <span className="text-muted">
                  {s.value.ruleKind === "substantiation"
                    ? `Substantiation on file${s.scope.propertyIds.length ? ` (${s.scope.propertyIds.map((id) => properties.find((p) => p.id === id)?.name ?? id).join(", ")} only)` : ""}: `
                    : s.value.ruleKind === "email_requirements"
                      ? "Checked once per email: "
                      : ""}
                  {s.value.summary}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The ownership index as a routing table (F12): content type × operating model → owner role. */
export function OwnerRoutingTable() {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-paper">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="border-b border-line bg-canvas text-left text-xs text-muted">
          <tr>
            <th className={th}>Content type</th>
            <th className={th}>Marriott-managed hotel (e.g., W Riverton, Courtyard Riverton Airport)</th>
            <th className={th}>Franchised hotel (e.g., Courtyard Riverton Downtown)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {ClaimType.options.map((ct) => {
            const r = OWNER_ROUTING[ct];
            return (
              <tr key={ct}>
                <td className={`${td} font-medium text-ink`}>{CLAIM_TYPE_LABEL[ct]}</td>
                <td className={`${td} text-ink-soft`}>{role(r.managed)}</td>
                <td className={`${td} ${r.franchised !== r.managed ? "font-medium text-ink" : "text-ink-soft"}`}>{role(r.franchised)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
