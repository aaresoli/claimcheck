import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ImpactClient } from "@/components/impact/impact-client";
import { loadHoldoutPFirstRun, loadHoldoutPLlmFirstRun } from "@/lib/eval/load";
import { TARGETS } from "@/lib/eval/harness";
import { measuredFromReport } from "@/lib/impact/model";

export const metadata: Metadata = {
  title: "Impact model",
  description: "Review time and cost under stated assumptions, using the routing measured on blind Holdout P",
};

export default function ImpactPage() {
  const rules = loadHoldoutPFirstRun();
  const llm = loadHoldoutPLlmFirstRun();
  return (
    <>
      <PageHeader
        title="What the measured numbers would mean for review time"
        description={
          <p>
            The routing figures below are measured on blind Holdout P, the frozen first run. Every time and cost figure is an
            assumption you can change. No reviewer has been timed yet, so treat the result as a worked example, not a finding.
          </p>
        }
      />
      {rules && llm ? (
        <ImpactClient
          runs={{
            rules: { label: "Rules only", measured: measuredFromReport(rules.report) },
            llm: { label: "Rules + local model", measured: measuredFromReport(llm.report) },
          }}
          targetMinutes={TARGETS.reviewMinutes}
        />
      ) : (
        <EmptyState title="The Holdout P results are missing">
          This page needs eval-results/first-run-p.json and eval-results/first-run-p-llm.json. Neither run can be shown
          until both files are present.
        </EmptyState>
      )}
    </>
  );
}
