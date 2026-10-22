import type { RequiredElement } from "@/lib/domain/schemas";

/** Email elements every brand requires (shared by the brand packs). */
export const unsubscribe: RequiredElement = {
  id: "unsubscribe",
  label: "Unsubscribe link",
  patterns: ["unsubscribe", "manage (your )?(email )?preferences", "opt out"],
};
export const terms: RequiredElement = {
  id: "terms",
  label: "Terms & conditions reference",
  patterns: ["terms (and|&) conditions", "terms apply", "see (full )?terms", "restrictions apply", "conditions apply"],
};
export const footer: RequiredElement = {
  id: "footer",
  label: "Sender footer (property name / address)",
  patterns: [
    "\\d+ [A-Z][a-z]+ (Street|St\\.?|Avenue|Ave\\.?|Boulevard|Blvd\\.?|Road|Rd\\.?|Drive|Dr\\.?|Lane|Ln\\.?|Place|Plaza|Square|Parkway|Rua|Avenida|Way)\\b",
    "you are receiving this",
  ],
};
