import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Owner inbox" };

export default function InboxPage() {
  return (
    <>
      <PageHeader title="Owner inbox" />
      <EmptyState title="Coming soon">This page is being built.</EmptyState>
    </>
  );
}
