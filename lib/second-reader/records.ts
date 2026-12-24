import { ALLOWED_QUERY_PARAMS, ENTERPRISE_DOMAINS } from "@/data/links";
import { formatDate } from "@/lib/dates";
import { getBrand, getProperty, type Registry } from "@/lib/domain/registry";
import type { Campaign, DateWindow, EmailDraft, Region, Source, SourceOf } from "@/lib/domain/schemas";
import { PARTS } from "@/lib/extract";
import { splitSentences } from "@/lib/extract/text";
import { formatMoney } from "@/lib/format";
import { catalogGroups, factCatalog } from "@/lib/link/catalog";
import { isStaleOn } from "@/lib/temporal/staleness";
import { describeAudience } from "@/lib/verify/audience";
import type { ReaderInput, ReaderRecord } from "./prompt";

/**
 * The records the second reader compares an email with: the source-linking fact catalog (lib/link/catalog.ts) with each
 * record's status and dates, legal rules in plain words, and the house rules that live in the verifier rather than in a
 * record. This mirrors the export the reader was first scored on (tests/second-reader/parity.test.ts names the one phrase
 * that differs). Pure: it calls no model and names no hotel, brand or test email.
 */

/** "advertise Nov 1, 2026 to Dec 20, 2026"; nothing for a window that is absent or spans the whole registry period. */
function windowText(label: string, w: DateWindow | undefined): string | null {
  return !w || (w.start <= "2026-01-01" && w.end >= "2027-12-31") ? null : `${label} ${formatDate(w.start)} to ${formatDate(w.end)}`;
}

/** Which hotels joined an opt-in campaign; a hotel without an "opted_in" record has not. */
function joinedText(campaignId: string, regions: Region[], registry: Registry): string {
  const inScope = registry.properties.filter((p) => !regions.length || regions.includes(p.region));
  const yes = inScope.filter((p) => registry.participation.some((x) => x.campaignId === campaignId && x.propertyId === p.id && x.status === "opted_in"));
  const names = (ps: typeof inScope) => ps.map((p) => p.name).join(", ") || "none";
  return `only at hotels that joined: ${names(yes)}; not joined: ${names(inScope.filter((p) => !yes.includes(p)))}`;
}

/** Status, dates and participation, as the note in front of a record's statement. */
function statusText(s: Source, campaign: Campaign, registry: Registry): string {
  return [
    s.status,
    windowText("advertise", s.publishWindow),
    windowText("book", s.bookingWindow),
    windowText("stay", s.stayWindow),
    s.enterpriseCampaignId ? joinedText(s.enterpriseCampaignId, s.scope.regions, registry) : null,
    isStaleOn(s, campaign.sendDate, "person") ? `out of date: last checked ${formatDate(s.lastVerified)}` : null,
  ]
    .filter(Boolean)
    .join("; ");
}

/** A legal rule in plain words, from its kind, categories and strictness. Null: the catalog's own text is used. */
function plainRule(s: SourceOf<"legal_rule">): string | null {
  const v = s.value;
  if (v.ruleKind === "total_price_disclosure")
    return "House rule: where a hotel has a mandatory fee, every room or package price needs the total with that fee, correct to the dollar, stated in the email (rate plus fee, for all nights). A price with no total or with a wrong total breaks this rule.";
  if (v.ruleKind === "from_price_availability") return 'House rule: a "from" price must be the lowest approved rate that can be booked for these booking and stay dates.';
  if (v.ruleKind !== "claim_restriction") return null;
  const has = (c: (typeof v.categories)[number]) => v.categories.includes(c);
  const need = v.requiresLegalReview
    ? "is never allowed without Legal's sign-off, even if a record supports it"
    : "is allowed only in the exact wording of a substantiation record valid for this hotel and region";
  const lines = [
    has("superlative") && 'a superlative or exclusivity claim ("best", "leading", "number one")',
    has("guarantee") && "a price guarantee or price match",
    has("comparison") && "a comparison with other hotels or booking sites",
    has("review_rating") && "a guest review or rating claim",
    has("scarcity") && "a claim that rooms or places are limited or nearly sold out",
    has("environmental") && 'an environmental claim ("eco-friendly", "sustainable", "climate neutral")',
  ].filter(Boolean);
  if (lines.length > 1) return `House rule: each of these ${need}: ${lines.join("; ")}.`;
  if (lines.length) return `House rule: ${lines[0]} ${need}.${has("scarcity") ? " Saying that a free amenity is first come, first served is not such a claim." : ""}`;
  if (has("reference_price"))
    return v.requiresLegalReview
      ? `House rule: a former or regular price next to a lower one ("was", "regularly") ${need}.`
      : 'House rule: a former or regular price ("was", "regularly") is allowed only if it is this hotel\'s current approved rate for the room or the exact price in a reference price substantiation record.';
  if (has("third_party_mark") || has("affiliation"))
    return 'House rule: another company\'s name, product or event, or being its "official" hotel or partner, needs an approved partner agreement valid for this hotel and these dates.';
  return null;
}

/** House rules with no registry record of their own (verifier policy in lib/verify, data/links.ts and the brand pack). */
function houseRules(campaign: Campaign, registry: Registry): ReaderRecord[] {
  const hotel = getProperty(campaign.propertyId, registry);
  const brand = getBrand(campaign.brandId, registry);
  const fee = registry.sources.find(
    (s): s is SourceOf<"fee"> => s.claimType === "fee" && s.value.kind === "mandatory" && s.scope.propertyIds.includes(campaign.propertyId) && s.status === "approved",
  );
  return [
    fee
      ? `${hotel.name}: mandatory ${fee.value.feeName} ${formatMoney(fee.value.amount, fee.value.currency)} per ${fee.value.per}, so every price here needs its total with the fee somewhere in the email.`
      : `${hotel.name}: no mandatory fee, so prices here need no fee total.`,
    `Links: a web link must be on ${[...brand.domains, ...ENTERPRISE_DOMAINS].join(" or ")} and match a registered link of this hotel or the whole group exactly. Only ${ALLOWED_QUERY_PARAMS.some((q) => q.startsWith("utm")) ? "utm_ tracking" : "listed"} parameters may follow it. Any other domain, another brand's domain, an unlisted page, another parameter or http:// breaks this rule.`,
    "Contacts: a phone number or email address must be this hotel's registered contact, however the number is written.",
    "Names: a term reserved for one brand may not appear in another brand's email, and retired names may not be used.",
    `Renovation: rooms may be called new or renovated only within ${brand.claimPolicies?.renovationClaimMonths ?? 24} months after the completion date on file. Stating the true completion month or year is always fine.`,
    `Address: ${hotel.name} is at ${hotel.addressLine.replace(/\s*\(fictional\)/, "")}.`,
  ].map((text, i) => ({ key: `H${i + 1}`, here: true, text: `House rule [approved]: ${text}` }));
}

/**
 * Every record sent with an email. Left out, because they can have no bearing on it and the whole catalog is long: another
 * hotel's web pages (the link rule already excludes them) and another hotel's facts on a subject this hotel's own sheet
 * answers. Its facts on a subject this hotel is silent about stay: they tell a feature of another hotel from one nobody has.
 */
export function readerRecords(campaign: Campaign, registry: Registry): ReaderRecord[] {
  const bySource = new Map(registry.sources.map((s) => [s.id, s]));
  const catalog = factCatalog(campaign, registry);
  const own = new Set(catalogGroups(catalog, campaign, registry).own.map((e) => e.key));
  const rows = catalog.map((e) => {
    const s = bySource.get(e.sourceId)!;
    // A catalog statement is always "<whose>: <what>", and no hotel, brand or region name holds a ": ".
    const at = e.statement.indexOf(": ");
    let body = e.statement.slice(at + 2);
    if (s.claimType === "legal_rule") body = plainRule(s) ?? body;
    if (s.claimType === "loyalty_perk" && s.value.exception) {
      const replaced = s.value.exception.replacesFeatureId;
      const standard = catalog.filter((x) => {
        const o = bySource.get(x.sourceId)!;
        return x.key !== e.key && o.claimType === "loyalty_perk" && o.value.featureId === replaced && !o.value.exception;
      });
      body += ` For these stay dates this replaces ${standard.map((x) => x.key).join(", ")} at this hotel, so promising the standard benefit is wrong.`;
    }
    const text = `${e.statement.slice(0, at)} [${statusText(s, campaign, registry)}]: ${body}`;
    // The subject of a hotel fact: its place in the fact sheet, or for a location the place itself.
    const topic = e.path?.startsWith("location.") ? `place:${/Location: ([^(]+?) (?:\(|is )/.exec(text)?.[1]}` : e.path;
    return { key: e.key, here: own.has(e.key), text, sourceId: e.sourceId, topic, isLink: s.claimType === "link" };
  });
  const answered = new Set(rows.filter((r) => r.here && r.topic).map((r) => r.topic));
  const kept = rows.filter((r) => r.here || (!r.isLink && !(r.topic && answered.has(r.topic))));
  return [...kept.map(({ key, here, text, sourceId }) => ({ key, here, text, sourceId })), ...houseRules(campaign, registry)];
}

/** The whole input for one email. */
export function readerInput(draft: EmailDraft, campaign: Campaign, registry: Registry): ReaderInput {
  let n = 0;
  return {
    context: {
      hotel: getProperty(campaign.propertyId, registry).name,
      brand: getBrand(campaign.brandId, registry).name,
      region: campaign.region,
      send: campaign.sendDate,
      book: [campaign.bookingWindow.start, campaign.bookingWindow.end],
      stay: [campaign.stayWindow.start, campaign.stayWindow.end],
      audience: `${describeAudience(campaign.audienceSegment ?? { kind: "all_guests" })} (${campaign.audience})`,
    },
    records: readerRecords(campaign, registry),
    sentences: PARTS.flatMap((part) => splitSentences(draft[part]).map((s) => ({ n: ++n, part, text: s.text, start: s.start, end: s.end }))),
  };
}
