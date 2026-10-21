import { inventory } from "@/data/inventory";
import { pastEmails } from "@/data/past-emails";
import { owners, OWNER_ROUTING } from "@/data/owners";
import { SCQ, SME_QUESTIONS } from "@/data/scq";
import { SAMPLE_DISCLAIMER } from "@/data/config";
import { AUTHORITY_MAP } from "@/lib/authority/map";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import { ClaimType } from "@/lib/domain/schemas";

/**
 * SME briefing pack (sponsor feedback F3): the SCQ, the data source inventory with the reason each source is needed,
 * the content authority map, the ownership index and open questions for a data-governance expert. Pure functions over
 * committed data, exported as Markdown and CSV from /api/sme-pack.
 */

const mdCell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
const role = (id: string) => owners.find((o) => o.id === id)?.role ?? id;

/** How many registry records link to each inventory entry. */
export function inventoryRecordCounts(reg: Registry = staticRegistry): Map<string, number> {
  const counts = new Map<string, number>();
  const records: Array<{ inventoryId: string }> = [...reg.sources, ...reg.brands, ...reg.properties, ...reg.owners, ...reg.participation, ...pastEmails];
  for (const r of records) counts.set(r.inventoryId, (counts.get(r.inventoryId) ?? 0) + 1);
  return counts;
}

export function smePackMarkdown(generatedOn: string, reg: Registry = staticRegistry): string {
  const counts = inventoryRecordCounts(reg);
  const levels = ["enterprise", "property", "governance"] as const;
  return [
    "# ClaimCheck — SME briefing pack (data governance)",
    "",
    `> ${SAMPLE_DISCLAIMER} Generated ${generatedOn}. Every source below is sample data modeled on public information; role names only.`,
    "",
    "## 1. Situation → Complication → Question",
    "",
    `**Situation.** ${SCQ.situation}`,
    "",
    "**Complication.**",
    ...SCQ.complication.map((c) => `- **${c.title}:** ${c.body}`),
    "",
    `**Question.** ${SCQ.question}`,
    "",
    "## 2. Data source inventory",
    "",
    "Every record ClaimCheck uses links to one of these entries. *Why needed* says what goes wrong without it.",
    "",
    ...levels.flatMap((level) => [
      `### ${level[0].toUpperCase()}${level.slice(1)} level`,
      "",
      "| Source | Owner | Scope | Refresh | Backs | Why it's needed | Production analog | Public basis of the sample | Records |",
      "|---|---|---|---|---|---|---|---|---|",
      ...inventory
        .filter((e) => e.level === level)
        .map(
          (e) =>
            `| ${mdCell(e.name)} | ${mdCell(e.ownerRole)} | ${mdCell(e.scope)} | ${mdCell(e.refreshCadence)} | ${mdCell(e.backs.join("; "))} | ${mdCell(e.whyNeeded)} | ${mdCell(e.productionAnalog)} | ${mdCell(e.publicBasis)} | ${counts.get(e.id) ?? 0} |`,
        ),
      "",
    ]),
    "## 3. Content authority map",
    "",
    "| Order | Content | Authority | Direction | Changed only through | Rule |",
    "|---|---|---|---|---|---|",
    ...[...AUTHORITY_MAP]
      .sort((a, b) => a.precedence - b.precedence)
      .map(
        (r) =>
          `| ${r.precedence + 1} | ${mdCell(r.label)} | ${mdCell(r.authorityLabel)} | ${mdCell(r.direction)} | ${mdCell(r.modifiedBy.map((id) => inventory.find((e) => e.id === id)?.name ?? id).join(", ") || "—")} | ${mdCell(r.rule)} |`,
      ),
    "",
    "## 4. Ownership index",
    "",
    "| Content type | Marriott-managed hotel | Franchised hotel |",
    "|---|---|---|",
    ...ClaimType.options.map((ct) => `| ${CLAIM_TYPE_LABEL[ct]} | ${mdCell(role(OWNER_ROUTING[ct].managed))} | ${mdCell(role(OWNER_ROUTING[ct].franchised))} |`),
    "",
    "| Owner role | Team | Response SLA (sample) | Escalates to | Helpline (sample) |",
    "|---|---|---|---|---|",
    ...reg.owners.map((o) => `| ${mdCell(o.role)} | ${mdCell(o.team)} | ${o.slaHours} business hours | ${mdCell(o.escalatesTo)} | ${mdCell(o.helpline)} |`),
    "",
    "## 5. Open questions for a data-governance expert",
    "",
    ...SME_QUESTIONS.map((q, i) => `${i + 1}. ${q}`),
    "",
  ].join("\n");
}

const csvCell = (s: string | number) => {
  const t = String(s);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** One CSV of the inventory (one row per entry) — the table SMEs annotate. */
export function smePackCsv(reg: Registry = staticRegistry): string {
  const counts = inventoryRecordCounts(reg);
  const header = ["id", "level", "name", "owner_role", "scope", "refresh_cadence", "backs", "why_needed", "production_analog", "public_basis", "records", "authority_categories"];
  const rows = inventory.map((e) => [
    e.id,
    e.level,
    e.name,
    e.ownerRole,
    e.scope,
    e.refreshCadence,
    e.backs.join("; "),
    e.whyNeeded,
    e.productionAnalog,
    e.publicBasis,
    counts.get(e.id) ?? 0,
    AUTHORITY_MAP.filter((r) => r.backedBy.includes(e.id) || r.modifiedBy.includes(e.id))
      .map((r) => r.label)
      .join("; "),
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}
