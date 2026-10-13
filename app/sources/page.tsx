import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Authority registry" };

export default function SourcesPage() {
  return (
    <>
      <PageHeader title="Authority registry" />
      <EmptyState title="Coming soon">This page is being built.</EmptyState>
    </>
  );
}
