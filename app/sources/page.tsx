import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ResetDemo } from "@/components/reset-demo";
import { Registry } from "@/components/sources/registry";
import { effectiveRegistry, readState } from "@/lib/runtime/store";

export const metadata: Metadata = { title: "Authority registry" };
export const dynamic = "force-dynamic";

export default async function SourcesPage({ searchParams }: { searchParams: Promise<{ inventory?: string }> }) {
  const { inventory } = await searchParams;
  const state = readState();
  const registry = effectiveRegistry(state);
  const counts = { approved: 0, draft: 0, retired: 0 };
  for (const s of registry.sources) counts[s.status] += 1;
  return (
    <>
      <PageHeader
        eyebrow="Authority registry"
        title="Every approved source a claim can rely on"
        description={
          <>
            {registry.sources.length} sources ({counts.approved} approved, {counts.draft} draft, {counts.retired} retired), each with one owner, a scope, and publish / booking / stay
            windows. Sample data unless marked PUBLIC.
          </>
        }
        actions={<ResetDemo />}
      />
      <Registry sources={registry.sources} overrides={state.overrides} initialInventory={inventory ?? ""} />
    </>
  );
}
