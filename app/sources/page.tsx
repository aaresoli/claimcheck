import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ResetDemo } from "@/components/reset-demo";
import { Registry } from "@/components/sources/registry";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import { ClaimType } from "@/lib/domain/schemas";
import { effectiveRegistry, readState } from "@/lib/runtime/store";
import { currentPersona } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Authority registry" };
export const dynamic = "force-dynamic";

export default async function SourcesPage({ searchParams }: { searchParams: Promise<{ inventory?: string; source?: string }> }) {
  const persona = await currentPersona();
  const { inventory, source } = await searchParams;
  const state = readState();
  const registry = effectiveRegistry(state);
  // Reverse index: which approved emails cite each source (for the source panel's "relied on by").
  const citedBy: Record<string, Array<{ auditId: string; subject: string; sendDate: string }>> = {};
  for (const a of state.audits) {
    for (const id of new Set(a.claims.flatMap((c) => c.sources.map((s) => s.id)))) {
      (citedBy[id] ??= []).push({ auditId: a.id, subject: a.draft.subject, sendDate: a.campaign.sendDate });
    }
  }
  const counts = { approved: 0, draft: 0, retired: 0 };
  for (const s of registry.sources) counts[s.status] += 1;
  const publicCount = registry.sources.filter((s) => s.provenance.kind === "PUBLIC").length;
  const byType = ClaimType.options.map((t) => ({ t, n: registry.sources.filter((s) => s.claimType === t).length }));
  return (
    <>
      <PageHeader
        eyebrow="Authority registry"
        title="Every approved source a claim can rely on"
        description={
          <>
            {registry.sources.length} sources ({counts.approved} approved, {counts.draft} draft, {counts.retired} retired) for {registry.properties.length} hotels and{" "}
            {registry.brands.length} brands, each with one owner, a scope, and publish / booking / stay windows. Sample data unless marked PUBLIC ({publicCount} public
            citations).
          </>
        }
        actions={<ResetDemo />}
      />
      <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" aria-label="Sources by content type">
        {byType.map(({ t, n }) => (
          <div key={t} className="rounded-lg border border-line bg-paper px-3 py-2">
            <dt className="truncate text-[11px] text-muted">{CLAIM_TYPE_LABEL[t]}</dt>
            <dd className="text-lg font-semibold text-ink tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <Registry
        sources={registry.sources}
        overrides={state.overrides}
        initialInventory={inventory ?? ""}
        initialSelected={registry.sources.some((s) => s.id === source) ? source : undefined}
        citedBy={citedBy}
        persona={persona}
      />
    </>
  );
}
