import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Why this matters" };

export default function WhyPage() {
  return (
    <>
      <PageHeader title="Why this matters" />
      <EmptyState title="Coming soon">This page is being built.</EmptyState>
    </>
  );
}
