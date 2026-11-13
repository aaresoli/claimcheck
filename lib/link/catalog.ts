import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { findProperty, type Registry } from "@/lib/domain/registry";
import type { Campaign, DayOfWeek, Source } from "@/lib/domain/schemas";
import { describeAudience, requiredAudience } from "@/lib/verify/audience";
import { figuresIn, saysFree, type GuardData } from "./guards";

/**
 * The fact catalog for source linking: the whole registry flattened into short, plain-language facts the model can
 * point at. Every source is included, whatever its property, brand, status or dates, because pointing at an expired,
 * draft or other-hotel record is how such a mistake is caught (the verdict then takes that record's status). One entry per
 * atomic fact: a rate, a fee, an offer with its terms, a loyalty benefit, a partner agreement, a rule, and for a property
 * fact sheet one entry per amenity, location, pricing and renovation fact.
 *
 * Statements name the property or brand a fact belongs to and its values, never the record's status or validity dates
 * (the model judges meaning; rules judge validity). Guard data is read from the structured value with the same parsers the
 * guards apply to the email (lib/link/guards.ts). Keys (F1, F2, …) follow registry order, so they are stable for a given
 * registry. Pure; no brand, property or corpus is named here.
 */

export interface CatalogEntry {
  key: string;
  sourceId: string;
  /** Where in the source the fact is, when the source holds several ("amenities.spa", "location.0", "pricing"). */
  path?: string;
  claimType: Source["claimType"];
  /** One line: whose fact it is and what it says. */
  statement: string;
  guard: GuardData;
  /**
   * False for records that state a rule rather than a fact about the hotel (legal rules other than a substantiation, brand
   * rules, protected marks). Linking never passes, or finds a contradiction, on them.
   */
  backsFacts: boolean;
}

const DAY: Record<DayOfWeek, string> = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
const days = (d: DayOfWeek[]) => d.map((x) => DAY[x]).join(", ");

/** Whose fact it is: the properties it is scoped to, else its brands, else every brand; plus its regions. */
function whose(s: Source, reg: Registry): string {
  const who = s.scope.propertyIds.length
    ? s.scope.propertyIds.map((id) => findProperty(id, reg)?.name ?? id).join(", ")
    : s.scope.brandIds.length
      ? s.scope.brandIds.map((id) => reg.brands.find((b) => b.id === id)?.name ?? id).join(", ")
      : "All brands";
  return s.scope.regions.length ? `${who} (${s.scope.regions.join(", ")})` : who;
}

interface Fact {
  path?: string;
  body: string;
  /** Figures stated in structured fields, beyond those written in `body`. */
  numbers?: number[];
  dates?: string[];
  free?: boolean;
  charged?: boolean;
  available?: boolean;
  backsFacts?: boolean;
}

const featureLabel = (id: string, reg: Registry) => reg.features.find((f) => f.id === id)?.label ?? id.replace(/_/g, " ");
const sentence = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

function factsOf(s: Source, reg: Registry): Fact[] {
  switch (s.claimType) {
    case "rate": {
      const v = s.value;
      return [{ body: `${v.roomType} room rate ${formatMoney(v.amount, v.currency)} per night.`, numbers: [v.amount], charged: true }];
    }
    case "fee": {
      const v = s.value;
      if (v.kind === "none") return [{ body: `No ${v.feeName}.`, free: true }];
      return [
        {
          body: `${v.feeName} ${formatMoney(v.amount, v.currency)} per ${v.per} (${v.kind === "mandatory" ? "mandatory, charged on every stay" : "optional, charged when used"}).`,
          numbers: [v.amount],
          charged: v.amount > 0,
          free: v.amount === 0,
        },
      ];
    }
    case "offer": {
      const v = s.value;
      const c = v.conditions;
      const parts = [
        v.discountPercent ? `${v.discountPercent}% off` : null,
        v.packagePrice ? `package price ${formatMoney(v.packagePrice.amount, v.packagePrice.currency)} for ${v.packagePrice.nights} nights` : null,
        v.mechanic === "third_night_free" ? "third night free" : v.mechanic === "two_for_one" ? "two for one" : null,
        v.includes.length ? `includes ${v.includes.map((f) => featureLabel(f, reg).toLowerCase()).join(", ")} at no extra charge` : null,
        v.minNights ? `minimum stay ${v.minNights} nights` : null,
        c?.stayNights?.length ? `stay nights ${days(c.stayNights)}` : null,
        c?.arrivalDays?.length ? `arrival on ${days(c.arrivalDays)}` : null,
        c?.advancePurchaseDays !== undefined ? `book at least ${c.advancePurchaseDays} days ahead` : null,
        c?.blackout?.length ? `blackout dates ${c.blackout.map((w) => (w.start === w.end ? formatDate(w.start) : `${formatDate(w.start)} to ${formatDate(w.end)}`)).join("; ")}` : null,
        c?.refundable !== undefined ? (c.refundable ? "refundable" : "prepaid, non-refundable") : null,
      ].filter(Boolean);
      return [
        {
          body: `Offer "${v.offerName}": ${parts.join("; ") || "see terms"}. Terms: ${sentence(v.terms)}`,
          numbers: [v.discountPercent, v.packagePrice?.amount, v.packagePrice?.nights, v.minNights, c?.advancePurchaseDays].filter((x): x is number => x !== undefined),
          dates: c?.blackout?.flatMap((w) => [w.start, w.end]) ?? [],
          free: v.includes.length > 0 || v.mechanic === "third_night_free",
        },
      ];
    }
    case "loyalty_perk": {
      const v = s.value;
      const required = requiredAudience(s);
      const what = [
        v.multiplier ? `${v.multiplier}X points` : null,
        v.kind === "member_discount" && v.percent ? `members save ${v.percent}%` : null,
        v.kind === "elite_bonus" && v.percent ? `${v.percent}% bonus points` : null,
        v.kind !== "member_discount" && v.kind !== "elite_bonus" && v.percent ? `${v.percent}%` : null,
        v.points ? `${v.points.toLocaleString("en-US")} bonus points` : null,
        v.featureId ? featureLabel(v.featureId, reg).toLowerCase() : null,
      ].filter(Boolean);
      const exception = v.exception
        ? `Exception at this hotel: ${featureLabel(v.exception.replacesFeatureId, reg).toLowerCase()} is replaced by ${v.exception.substitute.description} (${v.exception.reason})`
        : "";
      return [
        {
          body: `Loyalty benefit "${v.perkName}": ${what.join(", ") || v.kind.replace(/_/g, " ")}${required ? `, for ${describeAudience(required)}` : ""}.${exception ? ` ${sentence(exception)}` : ""} Conditions: ${sentence(v.conditions)}`,
          numbers: [v.multiplier, v.percent, v.points, v.exception?.substitute.amount].filter((x): x is number => x !== undefined),
          free: v.kind === "benefit" || v.kind === "property_exception" || Boolean(v.featureId),
        },
      ];
    }
    case "property_fact": {
      const v = s.value;
      const out: Fact[] = v.amenities.map((a) => ({
        path: `amenities.${a.featureId}`,
        body: `${featureLabel(a.featureId, reg)}: ${a.available ? (a.complimentary ? "offered, free for every guest" : "offered, not free") : "not offered"}. ${sentence(a.detail)}`,
        available: a.available,
        free: a.available && a.complimentary,
        // An amenity that is offered but not free for every guest carries a charge (its detail says what).
        charged: a.available && !a.complimentary,
      }));
      if (v.pricing) {
        const p = v.pricing;
        out.push({
          path: "pricing",
          body: `Room prices ${p.taxesIncluded ? "include taxes" : "do not include taxes"}${p.vatIncluded !== undefined ? `; VAT ${p.vatIncluded ? "included" : "not included"}` : ""}. Wording on file: "${p.approvedPhrase}".${p.note ? ` ${sentence(p.note)}` : ""}`,
        });
      }
      (v.location ?? []).forEach((l, i) => {
        const how = [l.walkMinutes !== undefined ? `${l.walkMinutes} minutes' walk` : null, l.driveMinutes !== undefined ? `${l.driveMinutes} minutes' drive` : null].filter(Boolean).join(", ");
        out.push({
          path: `location.${i}`,
          body: `Location: ${l.place}${l.aliases.length ? ` (also "${l.aliases.join('", "')}")` : ""} is ${how || "nearby"} from the hotel.${l.note ? ` ${sentence(l.note)}` : ""}`,
          numbers: [l.walkMinutes, l.driveMinutes].filter((x): x is number => x !== undefined),
        });
      });
      if (v.renovation) {
        const r = v.renovation;
        out.push({
          path: "renovation",
          body: `Renovation of ${r.scope} completed ${formatDate(r.completedOn)}.`,
          numbers: [Number(r.completedOn.slice(0, 4))],
          dates: [r.completedOn],
        });
      }
      return out;
    }
    case "brand_rule": {
      const v = s.value;
      if (v.ruleKind === "exclusive_terms")
        return [{ body: `Brand rule: the terms ${v.terms.map((t) => `"${t}"`).join(", ")} are reserved for ${reg.brands.find((b) => b.id === v.exclusiveTo)?.name ?? v.exclusiveTo}.`, backsFacts: false }];
      if (v.ruleKind === "retired_terms")
        return [{ body: `Brand rule: retired names ${v.terms.map((t) => `"${t.term}" (now "${t.replacement}")`).join(", ")}.`, backsFacts: false }];
      return [{ body: `Brand rule: ${v.rules.map(sentence).join(" ")}`, backsFacts: false }];
    }
    case "legal_rule": {
      const v = s.value;
      if (v.ruleKind === "substantiation") {
        const price = v.price ? ` Price on file: ${formatMoney(v.price.amount, v.price.currency)}${v.price.roomType ? ` (${v.price.roomType})` : ""}.` : "";
        return [{ body: `Substantiation on file for ${v.category.replace(/_/g, " ")} wording: ${sentence(v.summary)}${price}`, numbers: v.price ? [v.price.amount] : [] }];
      }
      return [{ body: `Legal rule: ${sentence(v.summary)}`, backsFacts: false }];
    }
    case "link":
      return [{ body: `Registered ${s.value.purpose} link: ${s.value.url} (${s.value.label}).` }];
    case "partner_mark": {
      const v = s.value;
      if (v.kind === "partner_agreement")
        return [{ body: `Partner agreement with ${v.partner}${v.aliases.length ? ` (also "${v.aliases.join('", "')}")` : ""}; agreed wording: "${v.approvedCopy}"; permitted uses: ${v.permittedUses.join(", ")}.` }];
      return [
        {
          body: `Protected mark "${v.mark}" (rights holder ${v.rightsHolder}); any mention needs ${v.onMention === "legal_review" ? "legal review" : "a rights check"}.`,
          backsFacts: false,
        },
      ];
    }
  }
}

function guardOf(f: Fact, reference: string): GuardData {
  const fig = figuresIn(f.body, reference);
  return {
    numbers: [...new Set([...fig.numbers, ...(f.numbers ?? [])])],
    times: fig.times,
    days: fig.days,
    dates: [...new Set([...fig.dates.flatMap((d) => (d.start && d.start !== d.end ? [d.start, d.end] : [d.end])), ...(f.dates ?? [])])],
    allHours: fig.allHours,
    everyDay: fig.everyDay,
    free: f.free ?? (f.charged ? false : saysFree(f.body)),
    charged: f.charged ?? false,
    available: f.available ?? true,
  };
}

/**
 * Every fact in the registry, keyed F1, F2, … in registry order. The campaign's send date resolves dates written without
 * a year; nothing else about the campaign filters the catalog.
 */
export function factCatalog(campaign: Pick<Campaign, "sendDate">, registry: Registry): CatalogEntry[] {
  const out: CatalogEntry[] = [];
  for (const s of registry.sources) {
    const who = whose(s, registry);
    for (const f of factsOf(s, registry)) {
      out.push({
        key: `F${out.length + 1}`,
        sourceId: s.id,
        ...(f.path ? { path: f.path } : {}),
        claimType: s.claimType,
        statement: `${who}: ${f.body}`,
        guard: guardOf(f, campaign.sendDate),
        backsFacts: f.backsFacts ?? true,
      });
    }
  }
  return out;
}

/** The catalog as the model reads it: one "F12. statement" line per entry. */
export function catalogText(catalog: CatalogEntry[]): string {
  return catalog.map((e) => `${e.key}. ${e.statement}`).join("\n");
}

/** Find an entry by its source and path (how a stored proposal is resolved again against today's registry). */
export function findEntry(catalog: CatalogEntry[], ref: { sourceId: string; path?: string }): CatalogEntry | undefined {
  return catalog.find((e) => e.sourceId === ref.sourceId && (e.path ?? "") === (ref.path ?? ""));
}
