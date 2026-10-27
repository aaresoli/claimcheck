import type { Brand } from "@/lib/domain/schemas";
import { footer, terms, unsubscribe } from "./shared";

/**
 * Brand pack: Courtyard by Marriott. Voice data is the TEAM'S INTERPRETATION of public brand positioning, written for
 * this POC — not a Marriott brand standard. Text wordmark only.
 */
export const courtyard: Brand = {
  id: "courtyard",
  name: "Courtyard by Marriott",
  shortName: "Courtyard",
  domains: ["courtyard.example"],
  theme: { accent: "#0f766e", accentSoft: "#f0fdfa" },
  inventoryId: "INV-VOICE",
  groundedIn: "Team's interpretation of public Courtyard by Marriott positioning (brand website, press and social copy); not a Marriott brand standard.",
  positioning: "Practical, upbeat hotels for business and leisure travelers balancing productivity and comfort.",
  voiceDescriptors: ["practical", "upbeat", "efficient", "plain language", "business + leisure balance"],
  voiceDo: [
    "Lead with the practical benefit (Wi-Fi, workspace, location, breakfast)",
    "Use plain, friendly language",
    "Keep sentences clear and complete",
    "Show balance: get work done, then recharge",
  ],
  voiceDont: ["Hype and nightlife slang", "Unsupported superlatives", "Heavy exclamation marks", "W vocabulary (e.g., 'Whatever/Whenever', 'W Insider')"],
  bannedPhrases: ["epic", "insane", "turn up", "party all night", "lit", "wild night", "provocative", "after-party"],
  exclusiveTerms: ["The Bistro"],
  requiredElements: [unsubscribe, terms, footer],
  ipRules: ["Text wordmark only — never generate or recreate the Courtyard logo.", "Partner and designer names require a rights check before use."],
  style: { maxAvgSentenceWords: 20, maxExclamationsPer100Words: 1.5, secondPersonExpected: true },
  voiceNote: "Team's interpretation of public Courtyard by Marriott positioning (sample, not a brand standard).",
  registerWords: ["work", "business", "meeting", "meetings", "productive", "easy", "simple", "comfortable", "convenient", "wi-fi", "desk", "breakfast", "recharge", "practical", "plan", "trip"],
  nameMasks: ["\\bCourtyard( by Marriott)?\\b"],
  copy: {
    subjectWithOffer: "{offer} at {property}",
    subjectNoOffer: "Plan your stay at {property}",
    preheaderWithDiscount: "Save {percent}% on your next stay. Book by {bookBy}.",
    preheaderNoDiscount: "Simple, comfortable stays in {city}.",
    opener: "Traveling to {city}? We've made your stay simple.",
    offerLineWithParts: "With {offer}, you get {parts} on stays {stay}.",
    offerLineNoParts: "With {offer}, you get more for your stay on stays {stay}.",
    includesLine: " It comes with {includes}.",
    amenitiesLine: "The essentials are covered: {amenities}.",
    ctaLabel: "Book now",
    otherBrandRiskLine: "Your {otherTerm} will make it happen.",
    amenityOrder: ["wifi", "fitness_center", "meeting_space", "restaurant", "ev_charging"],
    restaurantPhrase: "dinner at {signature}",
  },
};
