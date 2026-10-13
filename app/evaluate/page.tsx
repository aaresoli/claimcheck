import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Evaluation" };

export default function EvaluatePage() {
  return (
    <>
      <PageHeader title="Evaluation" />
      <EmptyState title="Coming soon">This page is being built.</EmptyState>
    </>
  );
}
