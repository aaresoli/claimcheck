import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "How it works" };

export default function HowItWorksPage() {
  return (
    <>
      <PageHeader title="How it works" />
      <EmptyState title="Coming soon">This page is being built.</EmptyState>
    </>
  );
}
