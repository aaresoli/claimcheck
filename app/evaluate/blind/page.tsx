import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { BlindTest } from "@/components/evaluate/blind-test";
import { buildBlindSet, machineGuess } from "@/lib/eval/blind";
import { loadCorpus } from "@/lib/eval/corpus";
import { readState } from "@/lib/runtime/store";

export const metadata: Metadata = { title: "Brand blind test" };
export const dynamic = "force-dynamic";

export default async function BlindPage({ searchParams }: { searchParams: Promise<{ seed?: string }> }) {
  const { seed: raw } = await searchParams;
  // Default seed changes after every completed session, so each new tester gets a different set.
  const seed = Number.parseInt(raw ?? "", 10) || 1 + readState().blindTests.length * 7919;
  const items = buildBlindSet([...loadCorpus("main"), ...loadCorpus("holdout")], seed, 8);
  const machine = Object.fromEntries(items.map((i) => [i.itemId, machineGuess(i.draft)]));
  return (
    <>
      <PageHeader
        eyebrow="Human study · brand blind test"
        title="Can you tell W from Courtyard by voice alone?"
        description="Brand names, hotel names and brand-exclusive terms are masked. Pick the brand for each email. Target: reviewers identify the brand correctly at least 80% of the time."
      />
      <BlindTest items={items} nextSeed={seed + 1} machine={machine} />
    </>
  );
}
