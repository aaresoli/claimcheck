import type { Metadata } from "next";
import { scenarios } from "@/data/scenarios";
import { llmConfigured } from "@/lib/llm/config";
import { ReviewLoader } from "@/components/review/review-loader";

export const metadata: Metadata = { title: "Review workspace" };
export const dynamic = "force-dynamic";

export default function ReviewPage() {
  return <ReviewLoader scenarios={scenarios} llm={llmConfigured()} />;
}
