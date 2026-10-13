import type { ClaimType, Owner } from "@/lib/domain/schemas";

/** One owner per content type (decision approved by Accenture, Oct 9). Role names only — no real people. */
export const owners: Owner[] = [
  {
    id: "own-revenue",
    role: "Revenue Management",
    team: "Property & Regional Revenue Management",
    owns: ["rate", "fee"],
    description: "Sets and approves room rates and mandatory/optional fees for each property and date range.",
    slaHours: 24,
  },
  {
    id: "own-loyalty",
    role: "Marriott Bonvoy Loyalty",
    team: "Loyalty Program Management",
    owns: ["loyalty_perk"],
    description: "Owns member rates, points promotions and elite benefits, including their terms and date windows.",
    slaHours: 48,
  },
  {
    id: "own-marketing",
    role: "Regional / Property Marketing",
    team: "Regional Marketing & Promotions",
    owns: ["offer"],
    description: "Owns packages and promotions: names, inclusions, discounts and booking/stay windows.",
    slaHours: 24,
  },
  {
    id: "own-propops",
    role: "Property Operations",
    team: "Hotel Operations",
    owns: ["property_fact"],
    description: "Owns the property fact sheet: which amenities exist, what is complimentary and what is charged.",
    slaHours: 24,
  },
  {
    id: "own-brand",
    role: "Brand Standards",
    team: "Brand Marketing & Standards",
    owns: ["brand_rule"],
    description: "Owns brand voice, exclusive brand vocabulary, required email elements and IP/asset rules.",
    slaHours: 48,
  },
  {
    id: "own-legal",
    role: "Legal & Compliance",
    team: "Marketing Legal & Regulatory Compliance",
    owns: ["legal_rule"],
    description: "Owns advertising rules by region (fee disclosure, substantiation of superlatives and guarantees).",
    slaHours: 72,
  },
];

export const DEFAULT_OWNER_BY_CLAIM_TYPE: Record<ClaimType, string> = {
  rate: "own-revenue",
  fee: "own-revenue",
  loyalty_perk: "own-loyalty",
  offer: "own-marketing",
  property_fact: "own-propops",
  brand_rule: "own-brand",
  legal_rule: "own-legal",
};
