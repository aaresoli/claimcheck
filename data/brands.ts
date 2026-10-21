import type { Brand } from "@/lib/domain/schemas";

const unsubscribe = {
  id: "unsubscribe",
  label: "Unsubscribe link",
  patterns: ["unsubscribe", "manage (your )?(email )?preferences", "opt out"],
};
const terms = {
  id: "terms",
  label: "Terms & conditions reference",
  patterns: ["terms (and|&) conditions", "terms apply", "see (full )?terms", "restrictions apply", "conditions apply"],
};
const footer = {
  id: "footer",
  label: "Sender footer (property name / address)",
  patterns: ["\\d+ [A-Z][a-z]+ (Street|St\\.?|Avenue|Ave\\.?|Boulevard|Blvd\\.?|Road|Rd\\.?|Rua|Way)", "you are receiving this"],
};

/**
 * Brand voice data is the TEAM'S INTERPRETATION of public brand positioning, written for this POC.
 * It is not a Marriott brand standard.
 */
export const brands: Brand[] = [
  {
    id: "w-hotels",
    name: "W Hotels",
    domains: ["w-hotels.example"],
    inventoryId: "INV-VOICE",
    groundedIn: "Team's interpretation of public W Hotels positioning (brand website, press and social copy); not a Marriott brand standard.",
    shortName: "W",
    positioning:
      "Lifestyle luxury: bold design, music and nightlife energy, and a confident, provocative attitude.",
    voiceDescriptors: ["bold", "playful", "provocative", "nightlife / design / music", "short punchy lines", "confident second person"],
    voiceDo: [
      "Lead with energy: short, punchy lines",
      "Talk to the reader as 'you'",
      "Reference design, music, nightlife and the scene",
      "Be confident and a little cheeky — never crude",
    ],
    voiceDont: [
      "Corporate or productivity framing",
      "Discount-store language ('cheap', 'bargain')",
      "Long, hedged sentences",
      "Courtyard vocabulary (e.g., 'The Bistro')",
    ],
    bannedPhrases: ["cheap", "bargain", "budget-friendly", "no frills", "dear valued guest", "productive", "productivity", "business traveler"],
    exclusiveTerms: ["Whatever/Whenever", "W Insider", "WET Deck", "W Lounge"],
    requiredElements: [unsubscribe, terms, footer],
    ipRules: [
      "Text wordmark only — never generate or recreate the W logo.",
      "Partner and designer names require a rights check before use.",
    ],
    style: { maxAvgSentenceWords: 14, maxExclamationsPer100Words: 4, secondPersonExpected: true },
    voiceNote: "Team's interpretation of public W Hotels positioning (sample, not a brand standard).",
  },
  {
    id: "courtyard",
    name: "Courtyard by Marriott",
    domains: ["courtyard.example"],
    inventoryId: "INV-VOICE",
    groundedIn: "Team's interpretation of public Courtyard by Marriott positioning (brand website, press and social copy); not a Marriott brand standard.",
    shortName: "Courtyard",
    positioning:
      "Practical, upbeat hotels for business and leisure travelers balancing productivity and comfort.",
    voiceDescriptors: ["practical", "upbeat", "efficient", "plain language", "business + leisure balance"],
    voiceDo: [
      "Lead with the practical benefit (Wi-Fi, workspace, location, breakfast)",
      "Use plain, friendly language",
      "Keep sentences clear and complete",
      "Show balance: get work done, then recharge",
    ],
    voiceDont: [
      "Hype and nightlife slang",
      "Unsupported superlatives",
      "Heavy exclamation marks",
      "W vocabulary (e.g., 'Whatever/Whenever', 'W Insider')",
    ],
    bannedPhrases: ["epic", "insane", "turn up", "party all night", "lit", "wild night", "provocative", "after-party"],
    exclusiveTerms: ["The Bistro"],
    requiredElements: [unsubscribe, terms, footer],
    ipRules: [
      "Text wordmark only — never generate or recreate the Courtyard logo.",
      "Partner and designer names require a rights check before use.",
    ],
    style: { maxAvgSentenceWords: 20, maxExclamationsPer100Words: 1.5, secondPersonExpected: true },
    voiceNote: "Team's interpretation of public Courtyard by Marriott positioning (sample, not a brand standard).",
  },
];
