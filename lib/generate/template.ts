import { formatMoney } from "@/lib/format";
import { getBrand, getProperty, staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Campaign, EmailDraft, Source, SourceOf } from "@/lib/domain/schemas";
import { selectSources } from "@/lib/scope/assess";
import { featureById } from "@/data/features";

/**
 * Template-based draft generator (mock mode). It fills templates ONLY with values from approved, in-scope,
 * date-valid sources, links only to pages in the approved link repository, and writes a [NEEDS SOURCE: …] placeholder
 * when a fact it needs has no valid source (never a guess). It tags the sources it used, but the verifier never trusts
 * those tags.
 */

/** The drafter's marker for a fact it could not source (sponsor feedback F6a). */
export const needsSource = (what: string) => `[NEEDS SOURCE: ${what}]`;

export const RISKS = {
  wrong_price: "Wrong price (+$20 vs approved rate)",
  missing_fee: "Drop the total price incl. mandatory fee",
  fabricated_perk: "Add a perk no source offers",
  superlative: "Add an unsubstantiated price guarantee",
  other_brand_term: "Use the other brand's exclusive term",
} as const;
export type RiskKind = keyof typeof RISKS;

export interface GeneratedDraft {
  draft: EmailDraft;
  /** Source ids the generator says it used. Informational only — the verifier re-checks from the text. */
  usedSourceIds: string[];
  notes: string[];
  injected: RiskKind | null;
  generator: "template" | "llm";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

/** How each feature reads in copy. */
const PHRASE: Record<string, string> = {
  welcome_drink: "a welcome cocktail",
  live_dj: "live DJ sets",
  champagne: "champagne",
  late_checkout: "late checkout",
  breakfast: "daily breakfast",
  room_upgrade: "a room upgrade",
  rooftop_pool: "the heated rooftop pool",
  bar_lounge: "the lounge",
  spa: "the spa",
  fitness_center: "a 24-hour fitness center",
  meeting_space: "meeting space",
  ev_charging: "EV charging",
};

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function words(s: string): Set<string> {
  return new Set(s.toLowerCase().match(/[a-z0-9']+/g) ?? []);
}

function intentScore(offer: SourceOf<"offer">, intent: string): number {
  const iw = words(intent);
  return [...words(offer.value.offerName)].filter((w) => iw.has(w)).length;
}

function hasConflict(source: Source, valid: Source[]): boolean {
  return valid.some((o) => o.id !== source.id && o.subjectKey === source.subjectKey);
}

export function generateDraft(campaign: Campaign, opts: { risk?: RiskKind | null; registry?: Registry } = {}): GeneratedDraft {
  const registry = opts.registry ?? staticRegistry;
  const brand = getBrand(campaign.brandId, registry);
  const property = getProperty(campaign.propertyId, registry);
  const valid = selectSources(campaign, registry.sources).included.map((x) => x.source);
  const used = new Set<string>();
  const notes: string[] = [];
  const isW = brand.id === "w-hotels";
  // Brand vocabulary comes from brand data, never hard-coded copy.
  const signatureTerm = brand.exclusiveTerms[0];
  const otherBrandTerm = registry.brands.find((b) => b.id !== brand.id)!.exclusiveTerms[isW ? 0 : 1] ?? registry.brands.find((b) => b.id !== brand.id)!.exclusiveTerms[0];

  const offers = valid
    .filter((s): s is SourceOf<"offer"> => s.claimType === "offer")
    .sort((a, b) => intentScore(b, campaign.offerIntent) - intentScore(a, campaign.offerIntent));
  const offer = offers[0];
  // An offer the brief names but no valid source backs: say so instead of describing it from memory.
  const intent = campaign.offerIntent.toLowerCase();
  const namedOffer = registry.sources.find(
    (s): s is SourceOf<"offer"> => s.claimType === "offer" && s.matchTerms.some((t) => intent.includes(t.toLowerCase())),
  );
  const namedButUnsourced = namedOffer && !offers.some((o) => o.subjectKey === namedOffer.subjectKey) ? namedOffer : undefined;
  const rates = valid.filter((s): s is SourceOf<"rate"> => s.claimType === "rate").sort((a, b) => a.value.amount - b.value.amount);
  const rate = rates[0];
  const fee = valid.find((s): s is SourceOf<"fee"> => s.claimType === "fee" && s.value.kind === "mandatory");
  const noFee = valid.find((s): s is SourceOf<"fee"> => s.claimType === "fee" && s.value.kind === "none");
  const multiplier = valid.find((s): s is SourceOf<"loyalty_perk"> => s.claimType === "loyalty_perk" && s.value.kind === "points_multiplier");
  const bonus = valid.find((s): s is SourceOf<"loyalty_perk"> => s.claimType === "loyalty_perk" && s.value.kind === "bonus_points");
  const memberRate = valid.find((s): s is SourceOf<"loyalty_perk"> => s.claimType === "loyalty_perk" && s.value.kind === "member_discount");
  const sheet = valid.find((s): s is SourceOf<"property_fact"> => s.claimType === "property_fact");
  const amenityOrder = isW
    ? ["rooftop_pool", "bar_lounge", "spa", "fitness_center"]
    : ["wifi", "fitness_center", "meeting_space", "restaurant", "ev_charging"];
  const amenities = (sheet?.value.amenities ?? []).filter((a) => a.available && amenityOrder.includes(a.featureId));
  amenities.sort((a, b) => amenityOrder.indexOf(a.featureId) - amenityOrder.indexOf(b.featureId));
  if (sheet && amenities.length) used.add(sheet.id);

  const stay = `${longDate(campaign.stayWindow.start)} – ${longDate(campaign.stayWindow.end)}`;
  const bookBy = longDate(campaign.bookingWindow.end);
  const lines: string[] = [];
  let subject: string;
  let preheader: string;

  // Offer paragraph
  let offerLine = "";
  if (offer) {
    used.add(offer.id);
    const v = offer.value;
    const conflict = hasConflict(offer, valid);
    if (conflict) notes.push(`"${v.offerName}" has conflicting approved sources; its price was left out.`);
    const parts: string[] = [];
    if (v.discountPercent) parts.push(`${v.discountPercent}% off`);
    if (v.packagePrice && conflict) parts.push(needsSource(`${v.offerName} package price — approved sources disagree`));
    if (v.packagePrice && !conflict) {
      const pp = v.packagePrice;
      const priceText = fee
        ? `${formatMoney(pp.amount + fee.value.amount * pp.nights, pp.currency)} total for ${pp.nights} nights, including the ${formatMoney(fee.value.amount, fee.value.currency)} nightly ${fee.value.feeName}`
        : `${formatMoney(pp.amount, pp.currency)} for ${pp.nights} nights`;
      parts.push(priceText);
      if (fee) used.add(fee.id);
    }
    if (v.mechanic === "third_night_free") parts.push("your third night free");
    if (v.mechanic === "two_for_one") parts.push("two-for-one cocktails");
    // Included features are free with the offer; unknown phrasing falls back to the lexicon label.
    const inc = v.includes.map((f) => PHRASE[f] ?? `free ${featureById.get(f)?.label.toLowerCase() ?? f}`);
    const incText = inc.length ? ` It comes with ${list(inc)}.` : "";
    offerLine = isW
      ? `${v.offerName} is on for stays ${stay}${parts.length ? `: ${list(parts)}` : ""}.${incText}`
      : `With ${v.offerName}, you get ${parts.length ? list(parts) : "more for your stay"} on stays ${stay}.${incText}`;
  } else {
    notes.push("No approved, in-scope offer covers these dates; the draft sticks to rates and hotel facts.");
  }
  if (namedButUnsourced) {
    offerLine = [offerLine, `${namedButUnsourced.value.offerName}: ${needsSource(`${namedButUnsourced.value.offerName} terms valid for these dates`)}.`].filter(Boolean).join(" ");
    notes.push(`"${namedButUnsourced.value.offerName}" has no approved source valid for these dates, so the draft leaves a placeholder.`);
  }

  // Rate paragraph
  let rateLine = "";
  if (rate) {
    used.add(rate.id);
    const r = rate.value;
    if (fee) {
      used.add(fee.id);
      rateLine = `${r.roomType} rooms start at ${formatMoney(r.amount, r.currency)} per night — ${formatMoney(r.amount + fee.value.amount, r.currency)} per night total, including the ${formatMoney(fee.value.amount, fee.value.currency)} nightly ${fee.value.feeName}.`;
    } else {
      rateLine = `${r.roomType} rooms start at ${formatMoney(r.amount, r.currency)} per night${noFee ? ", with no resort fee" : ""}.`;
      if (noFee) used.add(noFee.id);
    }
  } else {
    rateLine = `Rooms are ${needsSource(`nightly rate for stays ${stay}`)} per night.`;
    notes.push("No approved rate covers these stay dates (e.g., rates not set yet), so the draft leaves a placeholder instead of a price.");
  }

  // Links: only registered pages valid for this hotel and these dates — the offer's own page, else the booking page (F5).
  const links = valid.filter((s): s is SourceOf<"link"> => s.claimType === "link" && s.value.purpose !== "faq");
  const cta =
    (offer && links.find((l) => l.value.purpose === "offer" && l.value.label.toLowerCase().includes(offer.value.offerName.toLowerCase()))) ??
    links.find((l) => l.value.purpose === "booking" && l.scope.propertyIds.includes(property.id));
  if (cta) used.add(cta.id);

  // Loyalty
  const loyaltyBits: string[] = [];
  const earn: string[] = [];
  if (multiplier) {
    used.add(multiplier.id);
    earn.push(`${multiplier.value.multiplier === 2 ? "double" : `${multiplier.value.multiplier}X`} points`);
  }
  if (bonus?.value.points) {
    used.add(bonus.id);
    earn.push(`${bonus.value.points.toLocaleString("en-US")} bonus points per stay`);
  }
  if (earn.length) loyaltyBits.push(`earn ${earn.join(" plus ")}`);
  if (memberRate?.value.percent && !offer?.value.discountPercent) {
    used.add(memberRate.id);
    loyaltyBits.push(`save ${memberRate.value.percent}% with the Member Rate`);
  }
  const loyaltyLine = loyaltyBits.length ? `Marriott Bonvoy members ${list(loyaltyBits)}. Book by ${bookBy}.` : `Book by ${bookBy}.`;

  // Amenities
  const amenityNames = amenities.slice(0, 3).map((a) => {
    if (a.featureId === "wifi" && a.complimentary) return "free Wi-Fi";
    if (a.featureId === "restaurant" && !isW) return `dinner at ${signatureTerm}`;
    return PHRASE[a.featureId] ?? featureById.get(a.featureId)?.label.toLowerCase() ?? a.featureId;
  });

  if (isW) {
    subject = offer ? `${offer.value.offerName}: you're on the list` : `${property.city} after dark`;
    preheader = offer?.value.discountPercent ? `${offer.value.discountPercent}% off at ${property.name}. Book by ${bookBy}.` : `Your next night out starts at ${property.name}.`;
    lines.push("Show up. Turn it up.");
    if (offerLine) lines.push(offerLine);
    if (rateLine) lines.push(rateLine);
    if (amenityNames.length) lines.push(`Your playground: ${list(amenityNames)}. Need anything? Our ${signatureTerm} service is on it.`);
    lines.push(loyaltyLine);
    if (cta) lines.push(`Book it: ${cta.value.url}`);
  } else {
    subject = offer ? `${offer.value.offerName} at ${property.name}` : `Plan your stay at ${property.name}`;
    preheader = offer?.value.discountPercent ? `Save ${offer.value.discountPercent}% on your next stay. Book by ${bookBy}.` : `Simple, comfortable stays in ${property.city}.`;
    lines.push(`Traveling to ${property.city}? We've made your stay simple.`);
    if (offerLine) lines.push(offerLine);
    if (rateLine) lines.push(rateLine);
    if (amenityNames.length) lines.push(`The essentials are covered: ${list(amenityNames)}.`);
    lines.push(loyaltyLine);
    if (cta) lines.push(`Book now: ${cta.value.url}`);
  }

  // Optional planted error (demo mode)
  const risk = opts.risk ?? null;
  if (risk) {
    const idx = lines.findIndex((l) => l === rateLine);
    switch (risk) {
      case "wrong_price":
        if (rate && idx >= 0) lines[idx] = rateLine.replace(formatMoney(rate.value.amount, rate.value.currency), formatMoney(rate.value.amount + 20, rate.value.currency)).replace(/ — .*$/, ".");
        else lines.push(`Rooms start at ${formatMoney(199, property.currency)} per night.`);
        break;
      case "missing_fee":
        if (rate && idx >= 0) lines[idx] = `${rate.value.roomType} rooms are just ${formatMoney(rate.value.amount, rate.value.currency)} per night.`;
        else lines.push(`Rooms are just ${formatMoney(229, property.currency)} per night.`);
        break;
      case "fabricated_perk":
        lines.splice(2, 0, "Every booking includes a complimentary bottle of champagne and a $30 food credit.");
        break;
      case "superlative":
        lines.splice(1, 0, "Reserve with us today and enjoy guaranteed lowest rates.");
        break;
      case "other_brand_term":
        lines.splice(2, 0, isW ? `Start your morning with breakfast at ${otherBrandTerm}.` : `Your ${otherBrandTerm} will make it happen.`);
        break;
    }
    notes.push(`Demo mode: injected a planted error — ${RISKS[risk]}.`);
  }

  const footer = `${property.name} · ${property.addressLine.replace(" (fictional)", "")}\nRates and offers subject to availability. Terms and conditions apply.\nUnsubscribe | Manage preferences`;
  return {
    draft: { subject, preheader, body: `${lines.join("\n\n")}\n\n${footer}` },
    usedSourceIds: [...used],
    notes,
    injected: risk,
    generator: "template",
  };
}
