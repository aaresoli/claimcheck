import type { BrandId, ClaimType, Provenance, SourceStatus } from "@/lib/domain/schemas";
import { CLAIM_TYPE_LABEL } from "@/lib/domain/labels";
import { Badge } from "@/components/ui/badge";

export function BrandChip({ brandId, short = false }: { brandId: BrandId; short?: boolean }) {
  return brandId === "w-hotels" ? <Badge tone="w">{short ? "W" : "W Hotels"}</Badge> : <Badge tone="cy">{short ? "Courtyard" : "Courtyard by Marriott"}</Badge>;
}

export function StatusBadge({ status }: { status: SourceStatus }) {
  if (status === "approved") return <Badge tone="pass">Approved</Badge>;
  if (status === "draft") return <Badge tone="clarify">Draft</Badge>;
  return <Badge tone="neutral">Retired</Badge>;
}

export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  if (provenance.kind === "PUBLIC")
    return (
      <a href={provenance.url} target="_blank" rel="noreferrer" title={provenance.citation} className="no-underline">
        <Badge tone="accent">PUBLIC ↗</Badge>
      </a>
    );
  return (
    <span title={`${provenance.note} Grounded in: ${provenance.groundedIn}`}>
      <Badge tone="neutral">SAMPLE</Badge>
    </span>
  );
}

export function ClaimTypeBadge({ type }: { type: ClaimType }) {
  return <Badge tone="neutral">{CLAIM_TYPE_LABEL[type]}</Badge>;
}
