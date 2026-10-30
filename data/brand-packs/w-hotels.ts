import type { Brand } from "@/lib/domain/schemas";
import { footer, terms, unsubscribe } from "./shared";

/**
 * Brand pack: W Hotels. Voice data is the TEAM'S INTERPRETATION of public brand positioning, written for this POC —
 * not a Marriott brand standard. Text wordmark only.
 */
export const wHotels: Brand = {
  id: "w-hotels",
  name: "W Hotels",
  shortName: "W",
  domains: ["w-hotels.example"],
  theme: { accent: "#a21caf", accentSoft: "#fdf4ff" },
  inventoryId: "INV-VOICE",
  groundedIn: "Team's interpretation of public W Hotels positioning (brand website, press and social copy); not a Marriott brand standard.",
  positioning: "Lifestyle luxury: bold design, music and nightlife energy, and a confident, provocative attitude.",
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
  exclusiveTerms: ["Whatever/Whenever", "W Insider", "WET Deck", "W Lounge", "WOW Suite", "Extreme WOW Suite"],
  requiredElements: [unsubscribe, terms, footer],
  ipRules: ["Text wordmark only — never generate or recreate the W logo.", "Partner and designer names require a rights check before use."],
  style: { maxAvgSentenceWords: 14, maxExclamationsPer100Words: 4, secondPersonExpected: true },
  voiceNote: "Team's interpretation of public W Hotels positioning (sample, not a brand standard).",
  toneTargets: {
    funny_serious: { target: 2, rationale: "Playful language leaves room for wit.", groundedIn: "Team's interpretation of public W Hotels website and social copy; not a Marriott standard." },
    formal_casual: { target: 5, rationale: "Direct, conversational copy favors casual language.", groundedIn: "Team's interpretation of public W Hotels website and social copy; not a Marriott standard." },
    respectful_irreverent: { target: 4, rationale: "The provocative attitude allows some cheekiness without being crude.", groundedIn: "Team's interpretation of public W Hotels website and social copy; not a Marriott standard." },
    enthusiastic_matter_of_fact: { target: 1, rationale: "Music and nightlife positioning calls for high energy.", groundedIn: "Team's interpretation of public W Hotels website and social copy; not a Marriott standard." },
  },
  registerWords: ["night", "nights", "scene", "dj", "music", "playlist", "rooftop", "design", "bold", "late", "party", "turn", "vibe", "glow", "after dark", "louder", "tempo", "show"],
  nameMasks: ["\\bW Hotels\\b", "(?<=\\bthe )W\\b"],
  copy: {
    subjectWithOffer: "{offer}: you're on the list",
    subjectNoOffer: "{city} after dark",
    preheaderWithDiscount: "{percent}% off at {property}. Book by {bookBy}.",
    preheaderNoDiscount: "Your next night out starts at {property}.",
    opener: "Show up. Turn it up.",
    offerLineWithParts: "{offer} is on for stays {stay}: {parts}.",
    offerLineNoParts: "{offer} is on for stays {stay}.",
    includesLine: " It comes with {includes}.",
    amenitiesLine: "Your playground: {amenities}. Need anything? Our {signature} service is on it.",
    ctaLabel: "Book it",
    otherBrandRiskLine: "Start your morning with breakfast at {otherTerm}.",
    amenityOrder: ["rooftop_pool", "bar_lounge", "spa", "fitness_center"],
  },
};
