import type { Metadata } from "next";
import { scenarios } from "@/data/scenarios";
import { llmConfigured } from "@/lib/llm/config";
import { ReviewLoader } from "@/components/review/review-loader";
import { openStudyTask, readStudy } from "@/lib/eval/study-store";
import { loadCorpus } from "@/lib/eval/corpus";
import { currentPersona } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Review workspace" };
export const dynamic = "force-dynamic";

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ study?: string; email?: string }> }) {
  const persona = await currentPersona();
  const { study: id, email } = await searchParams;
  const session = id ? readStudy(id) : null;
  const next = session?.assignments[session.responses.length];
  const studyItem = next?.condition === "tool" && next.emailId === email ? loadCorpus(next.set).find((x) => x.email.id === email) : undefined;
  if (session && studyItem && next) {
    await openStudyTask(session.id, next.emailId);
  }
  return <ReviewLoader persona={persona} scenarios={scenarios} llm={llmConfigured()} study={studyItem && session ? { sessionId: session.id, participantCode: session.participantCode, emailId: studyItem.email.id, campaign: studyItem.email.campaign, draft: studyItem.email.email } : undefined} />;
}
