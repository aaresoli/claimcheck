/**
 * Situation → Complication → Question framing (sponsor feedback F1, Oct 16). Shown on the overview and in the SME
 * briefing pack. Evidence is summarized modestly; see /why for the cases.
 */
export const PROBLEM_STATEMENT =
  "How do we help property marketers get approved content out faster, while showing who backs each claim and whether it is still current before anything is sent?";

export const SCQ = {
  situation:
    "Marriott wants an enterprise-wide AI tool, starting with W Hotels and Courtyard, that helps property marketers at franchised and managed hotels get approved promotional content out faster — with outputs that are relevant, evidence-backed, timely and on-brand.",
  complication: [
    {
      title: "Legal and reputational risk",
      body: "Companies answer for what their channels say: Air Canada was held liable for its chatbot (2024); the UK ASA ruled against hotel “from” prices that applied to too few rooms or dates; Marriott settled with Pennsylvania for $225,000 over resort fees (2023); and the US FTC fee rule requires total prices for lodging (May 2025).",
    },
    { title: "Ungrounded AI invents facts", body: "A model that isn't tied to approved, current sources fills gaps with plausible prices, perks and links." },
    {
      title: "An upbeat voice invites “people-pleasing”",
      body: "Writing in an energetic brand voice nudges the model to promise what sounds good — a free upgrade, a lower price, a pool the hotel doesn't have.",
    },
    { title: "Adoption", body: "The tool must be fast and trustworthy enough that busy property marketers choose to use it." },
  ],
  question: PROBLEM_STATEMENT,
};

/** Open questions for a data-governance expert (included in the SME briefing pack). */
export const SME_QUESTIONS: string[] = [
  "For each inventory entry, what is the system of record today (revenue management system, loyalty platform, property information system, CMS), and who can grant read access?",
  "How often does each source change, and what refresh cadence would keep ClaimCheck current — real time, daily batch, or on approval?",
  "How is staleness detected today? Is there a 'last verified' date or attestation for property facts, rates and offers — and an expiry date on claim evidence such as certificates and energy contracts?",
  "Who approves exceptions to brand standards or loyalty entitlements at a property, and where are those approvals recorded?",
  "At franchised hotels, which content does the owner's staff control versus Marriott, and how is that split recorded?",
  "Is there a single ownership index (RACI) for marketing content types, and what response SLA do content owners commit to?",
  "Where do approved links live (CMS, link manager), and how are retired pages and campaign landing pages tracked?",
  "How are enterprise campaign opt-ins recorded per hotel, and when does a hotel's decision become final?",
  "Which legal rules differ by region or market (fee display, email consent, environmental claims), who maintains them, and how quickly does a regulatory change reach marketers?",
  "What audit trail is required for a marketing approval (who, when, which sources, which text), and how long must it be kept?",
];
