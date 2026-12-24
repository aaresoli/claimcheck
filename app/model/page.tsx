import type { Metadata } from "next";
import { ModelCardView } from "@/components/model/model-card";
import card from "@/data/model-card.json";

export const metadata: Metadata = { title: "Fine-tuned model" };

export default function ModelPage() {
  return <ModelCardView raw={card} />;
}
