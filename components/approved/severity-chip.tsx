import { Badge } from "@/components/ui/badge";
import type { RecallSeverity } from "@/lib/review/severity";

const TONE = { low: "neutral", medium: "clarify", high: "escalate", critical: "escalate" } as const;

export function SeverityChip({ severity }: { severity: RecallSeverity }) {
  return <Badge tone={TONE[severity]}>Severity: {severity}</Badge>;
}
