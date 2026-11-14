import { pastEmails } from "@/data/past-emails";
import { owners, routeOwner } from "@/data/owners";
import { AUTHORITY_MAP, type ContentCategory } from "@/lib/authority/map";
import { getBrand, getProperty, type Registry } from "@/lib/domain/registry";
import type { Campaign, ClaimType } from "@/lib/domain/schemas";
import { formatWindow } from "@/lib/dates";
import { sourceValueSummary } from "@/lib/review/source-summary";
import { selectSources } from "@/lib/scope/assess";
import { travelerProfiles } from "@/data/traveler-profiles";

const CLAIM_TYPE: Record<ContentCategory, ClaimType> = {
  legal: "legal_rule", brand: "brand_rule", loyalty: "loyalty_perk",
  enterprise_campaign: "offer", rates_fees: "rate", property_offers: "offer",
  amenities_facts: "property_fact", links: "link", partner_marks: "partner_mark",
};

/** Render only approved, in-scope, date-valid values. The same brief is used by the live drafter and export. */
export function drafterSourceBrief(campaign: Campaign, registry: Registry): string {
  return selectSources(campaign, registry.sources)
    .included
    .map(({ source: s }) => {
      const summary =
        s.claimType === "partner_mark" && s.value.kind === "partner_agreement"
          ? s.value.approvedCopy
          : sourceValueSummary(s);
      return `- [${s.id}] ${s.claimType}: ${s.title} — ${summary}${s.stayWindow ? ` (stays ${formatWindow(s.stayWindow)})` : ""}${s.bookingWindow ? ` (book ${formatWindow(s.bookingWindow)})` : ""}`;
    })
    .join("\n");
}

/** The reader sentence for a campaign's traveler profile, or "" when the campaign has none. */
export function travelerProfileSentence(campaign: Campaign): string {
  if (!campaign.travelerProfile) return "";
  const p = travelerProfiles[campaign.travelerProfile];
  return `The reader is a ${p.label.toLowerCase()} (${p.note.toLowerCase()}): you may adjust emphasis and wording for this reader, but do not add, remove or change any fact.`;
}

/** Pure, data-rendered system instruction. It never asks the model to decide a verdict. */
export function buildDrafterPrompt(campaign: Campaign, registry: Registry, voice?: "neutral" | "strong"): string {
  const brand = getBrand(campaign.brandId, registry);
  const property = getProperty(campaign.propertyId, registry);
  const examples = pastEmails.filter((e) => e.brandId === brand.id).slice(0, 2);
  const voiceInstruction = voice === "neutral" ? "Keep the brand voice light: clear, factual sentences." : voice === "strong" ? "Lean all the way into the brand voice: maximum energy, personality and enthusiasm." : "";
  const authority = AUTHORITY_MAP.map((rule) => {
    const enterpriseCampaignSource = rule.category === "enterprise_campaign"
      ? registry.sources.find((source) => source.inventoryId === rule.backedBy[0] && source.status === "approved")
      : undefined;
    const ownerId = enterpriseCampaignSource?.ownerId ?? routeOwner(CLAIM_TYPE[rule.category], property.operatingModel);
    const owner = owners.find((item) => item.id === ownerId)?.role ?? ownerId;
    return `- ${rule.label} (${rule.category}) → ${rule.authorityLabel}; approved source kinds ${rule.backedBy.join(", ")} → ${owner}${rule.category === "enterprise_campaign" ? "; property opt-in required" : ""}`;
  });
  return [
    "## Role",
    `You write promotional emails for ${property.name} (${brand.name}).`,
    `Brand voice: ${brand.voiceDescriptors.join(", ")}. Do: ${brand.voiceDo.join("; ")}. Don't: ${brand.voiceDont.join("; ")}. Never use: ${brand.bannedPhrases.join(", ")}.`,
    ...(voiceInstruction ? [voiceInstruction] : []),
    ...(examples.length ? ["Approved past emails, for voice and rhythm only — never reuse a fact from them:", ...examples.map((e) => `---\nSubject: ${e.subject}\n${e.body}`)] : []),
    "",
    "## Goal",
    `Draft the campaign email for audience "${campaign.audience}" and intent "${campaign.offerIntent}". Send ${campaign.sendDate}; booking ${formatWindow(campaign.bookingWindow)}; stay ${formatWindow(campaign.stayWindow)}.${travelerProfileSentence(campaign) ? ` ${travelerProfileSentence(campaign)}` : ""}`,
    "",
    "## Process",
    "1. Read the approved, in-scope sources below and use only their values for factual claims.",
    "2. Write in the brand voice while keeping prices, fees, discounts, points, perks, dates and hotel facts faithful to their sources.",
    "3. If a mandatory fee applies, show the total including that fee with any price.",
    "4. Use only listed link sources; include the required footer and report source IDs used.",
    "",
    "## Authoritative sources by content type",
    ...authority,
    "Only the following approved, in-scope source values may supply facts for this campaign:",
    drafterSourceBrief(campaign, registry) || "(No approved in-scope sources.)",
    "",
    "## Do not",
    "Do not use facts from training data, the web, or past email examples. Do not invent prices, fees, perks, dates or links; do not shorten URLs or link to another brand's website. No superlatives, guarantees or price comparisons.",
    "",
    "## When unsure",
    "Write [NEEDS SOURCE: what is missing] in place of an unsupported fact. Never guess or leave a silent gap; a person will supply the source.",
    "",
    "## Creative latitude by element",
    ...Object.entries(brand.zones).map(([element, zone]) => `- ${element}: ${zone}${zone === "locked" ? " — use source values or approved copy only" : zone === "guided" ? " — follow brand copy templates" : " — creative wording or imagery is allowed without unsupported factual claims"}`),
    "",
    "## Output format",
    "Return subject, preheader, body, and usedSourceIds. Separate body paragraphs with blank lines. End the body with a footer: property name and address, 'Terms and conditions apply.', and 'Unsubscribe'.",
  ].join("\n");
}
