import type { DateWindow, LinkPurpose, Scope, Source } from "@/lib/domain/schemas";

/**
 * Approved link repository (inventory INV-LINKS, sponsor feedback F5). Every URL an email may contain, per brand and
 * property, plus shared enterprise pages and the FAQ pages shown in next steps. Domains use the reserved `.example`
 * TLD (RFC 2606) so no real Marriott URL is invented. A link on an approved domain that is not listed here needs
 * clarification; a link to another brand's domain or an unknown domain is escalated.
 */

/** Enterprise domains approved for every brand (loyalty pages and the internal brand hub). */
export const ENTERPRISE_DOMAINS = ["bonvoy.example", "brandhub.example"];

const ALWAYS: DateWindow = { start: "2026-01-01", end: "2027-12-31" };
const GROUNDED = "Link structure of public brand websites (property page, booking, offers, loyalty terms); the domain is a reserved .example name, so no real URL is invented.";
const W_SCOPE: Scope = { brandIds: ["w-hotels"], propertyIds: ["w-riverton"], regions: ["US"] };
const CY_SCOPE: Scope = { brandIds: ["courtyard"], propertyIds: ["courtyard-riverton-downtown"], regions: ["US"] };
const LIS_SCOPE: Scope = { brandIds: ["courtyard"], propertyIds: ["courtyard-lisbon-sample"], regions: ["EU"] };
const ALL: Scope = { brandIds: [], propertyIds: [], regions: [] };

function link(id: string, url: string, label: string, purpose: LinkPurpose, scope: Scope, publishWindow: DateWindow = ALWAYS, enterpriseCampaignId?: string): Source {
  return {
    id,
    claimType: "link",
    inventoryId: "INV-LINKS",
    ...(enterpriseCampaignId ? { enterpriseCampaignId } : {}),
    title: `Link — ${label}`,
    ownerId: "own-digital",
    scope,
    publishWindow,
    status: "approved",
    version: "v1",
    provenance: { kind: "SAMPLE", note: "Sample link repository entry.", groundedIn: GROUNDED },
    lastVerified: "2026-10-01",
    subjectKey: `link:${url}`,
    matchTerms: [],
    value: { url, label, purpose },
  };
}

export const linkSources: Source[] = [
  // W Riverton
  link("SRC-LNK-WRV-HOME", "https://w-hotels.example/riverton", "W Riverton home page", "property", W_SCOPE),
  link("SRC-LNK-WRV-BOOK", "https://w-hotels.example/riverton/book", "W Riverton booking page", "booking", W_SCOPE),
  link("SRC-LNK-WRV-HOLIDAY", "https://w-hotels.example/riverton/offers/holiday-weekend-takeover", "Holiday Weekend Takeover offer page", "offer", W_SCOPE, { start: "2026-11-01", end: "2026-12-31" }),
  link("SRC-LNK-WRV-WETDECK", "https://w-hotels.example/riverton/offers/winter-wet-deck-sessions", "Winter WET Deck Sessions offer page", "offer", W_SCOPE, { start: "2026-10-15", end: "2026-12-19" }),
  link("SRC-LNK-WRV-NYE", "https://w-hotels.example/riverton/offers/new-years-eve-rooftop", "New Year's Eve Rooftop Package page", "offer", W_SCOPE, { start: "2026-11-15", end: "2026-12-31" }),
  // Courtyard Riverton Downtown
  link("SRC-LNK-CYR-HOME", "https://courtyard.example/riverton-downtown", "Courtyard Riverton Downtown home page", "property", CY_SCOPE),
  link("SRC-LNK-CYR-BOOK", "https://courtyard.example/riverton-downtown/book", "Courtyard Riverton Downtown booking page", "booking", CY_SCOPE),
  link("SRC-LNK-CYR-WORKWEEK", "https://courtyard.example/riverton-downtown/offers/work-week-ready", "Work Week Ready offer page", "offer", CY_SCOPE, { start: "2026-10-15", end: "2026-12-15" }),
  link("SRC-LNK-CYR-PARKSTAY", "https://courtyard.example/riverton-downtown/offers/park-and-stay", "Park & Stay offer page", "offer", CY_SCOPE, { start: "2026-10-15", end: "2027-01-31" }),
  // Courtyard Lisbon Sample (EU)
  link("SRC-LNK-CYL-HOME", "https://courtyard.example/lisbon-sample", "Courtyard Lisbon Sample home page", "property", LIS_SCOPE),
  link("SRC-LNK-CYL-WINTER", "https://courtyard.example/lisbon-sample/offers/winter-city-break", "Winter City Break offer page", "offer", LIS_SCOPE, { start: "2026-10-15", end: "2027-02-15" }),
  // Enterprise pages (every brand)
  link("SRC-LNK-BONVOY-TERMS", "https://bonvoy.example/terms", "Marriott Bonvoy terms and conditions", "terms", ALL),
  link("SRC-LNK-BONVOY-JOIN", "https://bonvoy.example/join", "Join Marriott Bonvoy", "loyalty", ALL),
  link("SRC-LNK-BONVOY-PREFS", "https://bonvoy.example/email-preferences", "Email preferences / unsubscribe", "preferences", ALL),
  link("SRC-LNK-BONVOY-DOUBLEUP", "https://bonvoy.example/promotions/winter-double-up", "Winter Double Up registration page", "offer", { brandIds: [], propertyIds: [], regions: ["US"] }, { start: "2026-12-01", end: "2027-02-20" }, "CMP-WINTER-DOUBLE-UP"),
  // FAQ pages for next steps (internal brand hub)
  link("SRC-LNK-FAQ-REVENUE", "https://brandhub.example/help/rates-and-fees", "FAQ — rates and fees", "faq", ALL),
  link("SRC-LNK-FAQ-LOYALTY", "https://brandhub.example/help/loyalty-benefits", "FAQ — loyalty benefits and campaigns", "faq", ALL),
  link("SRC-LNK-FAQ-OFFERS", "https://brandhub.example/help/offers-and-packages", "FAQ — offers and packages", "faq", ALL),
  link("SRC-LNK-FAQ-FACTS", "https://brandhub.example/help/property-facts", "FAQ — property facts and amenities", "faq", ALL),
  link("SRC-LNK-FAQ-BRAND", "https://brandhub.example/help/brand-voice-and-ip", "FAQ — brand voice, naming and IP", "faq", ALL),
  link("SRC-LNK-FAQ-LEGAL", "https://brandhub.example/help/legal-review", "FAQ — legal review of marketing claims", "faq", ALL),
  link("SRC-LNK-FAQ-LINKS", "https://brandhub.example/help/approved-links", "FAQ — approved links", "faq", ALL),
];
