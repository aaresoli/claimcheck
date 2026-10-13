import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";

export default function OverviewPage() {
  return (
    <PageHeader
      eyebrow="ClaimCheck · POC"
      title="Temporal authority checks for brand marketing emails"
      description="How do we help property marketers get approved content out faster, while showing who backs each claim and whether it is still current before anything is sent?"
      actions={<ButtonLink href="/review">Start a review</ButtonLink>}
    />
  );
}
