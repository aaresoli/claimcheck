import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { BlindTest } from "@/components/evaluate/blind-test";
import { buildBlindSet, machineGuess } from "@/lib/eval/blind";
import { loadCorpus } from "@/lib/eval/corpus";
import { readState } from "@/lib/runtime/store";
import { brands } from "@/data/brands";
import { readStudy } from "@/lib/eval/study-store";
import { createBlindSession } from "@/lib/eval/blind-store";

export const metadata: Metadata = { title: "Brand blind test" };
export const dynamic = "force-dynamic";

export default async function BlindPage({ searchParams }: { searchParams: Promise<{ seed?: string; session?: string }> }) {
  const { seed: raw, session } = await searchParams;
  // Default seed changes after every completed session, so each new tester gets a different set.
  const seed = Number.parseInt(raw ?? "", 10) || 1 + readState().blindTests.length * 7919;
  const study = session ? readStudy(session) : null;
  const items = buildBlindSet([...loadCorpus("main"), ...loadCorpus("holdout")], seed, 8);
  const machine = Object.fromEntries(items.map((i) => [i.itemId, machineGuess(i.draft)]));
  const studySessionId = study && !study.blind ? study.id : undefined;
  const blindSession = await createBlindSession({ itemIds: items.map((i) => i.itemId), studySessionId });
  return (
    <>
      <PageHeader
        eyebrow="Human study · brand blind test"
        title={`Can you tell ${brands.slice(0, -1).map((b) => b.shortName).join(", ")} from ${brands.at(-1)?.shortName} by voice alone?`}
        description="Brand names, hotel names and brand-exclusive terms are masked. Pick the brand for each email. Target: reviewers identify the brand correctly at least 80% of the time."
      />
      <BlindTest items={items} nextSeed={seed + 1} machine={machine} brands={brands.map(({ id, name, shortName }) => ({ id, name, shortName }))} studySessionId={studySessionId} blindSessionId={blindSession.id} />
    </>
  );
}
