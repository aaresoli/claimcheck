import { ENTERPRISE_DOMAINS } from "@/data/links";
import type { Registry } from "@/lib/domain/registry";
import type { Brand, Campaign, LinkPurpose, SourceOf } from "@/lib/domain/schemas";
import { normalizeUrl } from "@/lib/extract/families";
import { assessSource } from "@/lib/scope/assess";

/**
 * Link checks (sponsor feedback F5). Domain policy first — a link to another brand's domain or to an unknown domain is
 * escalated — then the approved link repository: an approved domain whose exact page is not registered needs
 * clarification. Suggested replacements only ever come from the repository.
 */
export type DomainClass = "brand" | "enterprise" | "other_brand" | "unknown";

export interface DomainVerdict {
  cls: DomainClass;
  host: string;
  /** The brand that owns the domain, when it is a brand domain. */
  domainBrand?: Brand;
  /** Domains this campaign's brand may link to. */
  approved: string[];
}

const matchesDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Pure: is this host approved for the campaign's brand, shared by every brand, another brand's, or unknown? */
export function classifyDomain(host: string, brandId: string, registry: Registry): DomainVerdict {
  const own = registry.brands.find((b) => b.id === brandId);
  const approved = [...(own?.domains ?? []), ...ENTERPRISE_DOMAINS];
  if (own?.domains.some((d) => matchesDomain(host, d))) return { cls: "brand", host, domainBrand: own, approved };
  if (ENTERPRISE_DOMAINS.some((d) => matchesDomain(host, d))) return { cls: "enterprise", host, approved };
  const other = registry.brands.find((b) => b.id !== brandId && b.domains.some((d) => matchesDomain(host, d)));
  if (other) return { cls: "other_brand", host, domainBrand: other, approved };
  return { cls: "unknown", host, approved };
}

function linkSources(registry: Registry): Array<SourceOf<"link">> {
  return registry.sources.filter((s): s is SourceOf<"link"> => s.claimType === "link");
}

/** Repository entries for exactly this page (canonical URL match; query strings and trailing slashes ignored). */
export function registeredLinks(url: string, registry: Registry): Array<SourceOf<"link">> {
  const key = normalizeUrl(url)?.key;
  return key ? linkSources(registry).filter((s) => normalizeUrl(s.value.url)?.key === key) : [];
}

const GENERIC_TOKENS = new Set(["https", "http", "www", "com", "example", "offers", "offer", "html", "and", "the"]);
const tokens = (url: string) => {
  const n = normalizeUrl(url);
  const path = n ? n.key.slice(n.host.length) : url;
  return new Set(path.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !GENERIC_TOKENS.has(t)));
};
const PURPOSE_ORDER: LinkPurpose[] = ["booking", "property", "offer", "loyalty", "terms", "preferences", "faq"];

/**
 * The registered page to suggest instead: valid for this campaign, in scope for this hotel, never an internal FAQ page;
 * the one sharing the most path words with the bad link, then booking > property > offer pages.
 */
export function suggestLink(url: string, campaign: Campaign, registry: Registry): SourceOf<"link"> | undefined {
  const want = tokens(url);
  const pool = linkSources(registry).filter((s) => s.value.purpose !== "faq" && assessSource(s, campaign, registry.participation).valid);
  const score = (s: SourceOf<"link">) => [...tokens(s.value.url)].filter((t) => want.has(t)).length;
  return [...pool].sort((a, b) => score(b) - score(a) || PURPOSE_ORDER.indexOf(a.value.purpose) - PURPOSE_ORDER.indexOf(b.value.purpose))[0];
}
