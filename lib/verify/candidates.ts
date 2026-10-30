import { windowContains } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { featureById, relatedFeatureIds } from "@/data/features";
import { tierCovers } from "@/data/lexicon";
import { assessSource, type SourceAssessment } from "@/lib/scope/assess";
import type { AmenityFact, Campaign, Claim, DateWindow, Source, SourceOf } from "@/lib/domain/schemas";
import type { Registry } from "@/lib/domain/registry";
import { formatWindow } from "@/lib/dates";
import { roomTypeKey } from "@/lib/extract/rules";

export interface VerifyContext {
  campaign: Campaign;
  registry: Registry;
  /** Every claim extracted from the same email (used for total-price checks and offer references). */
  claims: Claim[];
  /** Sources matched by non-date claims, per sentence (filled by the first verification pass). */
  sentenceSources?: Map<string, string[]>;
}

/** A registry source that talks about the same thing as a claim, and whether it supports or contradicts it. */
export interface Candidate {
  source: Source;
  assessment: SourceAssessment;
  relation: "match" | "mismatch";
  /** What the source says, formatted for people. */
  sourceValue: string;
  /** Comparable value used to detect conflicts between sources with the same subject key. */
  compareKey?: string;
}

type Draft = Omit<Candidate, "assessment">;

const MANDATORY_FEE_WORDS = /(destination|resort|amenity|facility|urban|service|hidden|booking)/i;
/** Words that never identify which optional fee a claim is about ("pet fee" is about pets, not "fee"). */
const FEE_FILLER = new Set(["fee", "fees", "the", "and", "per", "one", "time"]);

/** The valid, in-scope mandatory fee for this campaign's property, if any. */
export function mandatoryFee(ctx: VerifyContext): SourceOf<"fee"> | undefined {
  return ctx.registry.sources.find(
    (s): s is SourceOf<"fee"> =>
      s.claimType === "fee" && s.value.kind === "mandatory" && assessSource(s, ctx.campaign).valid,
  );
}

function ofType<T extends Source["claimType"]>(ctx: VerifyContext, t: T): SourceOf<T>[] {
  return ctx.registry.sources.filter((s): s is SourceOf<T> => s.claimType === t);
}

/** If the claim names specific sources (e.g., an offer in the same sentence), keep only those when any qualify. */
function preferRefs<T extends Source>(list: T[], refs: string[]): T[] {
  const hit = list.filter((s) => refs.includes(s.id));
  return hit.length ? hit : list;
}

/** Offers / loyalty perks referenced anywhere in the email (by name). */
function emailRefs(ctx: VerifyContext): string[] {
  return [...new Set(ctx.claims.flatMap((c) => c.subjectRefs))];
}

/**
 * An offer's inclusions are promised only to guests who book that offer, so they back a perk claim only when the
 * email names the offer (in the claim's sentence or anywhere else in the email).
 */
function namesOffer(ctx: VerifyContext, refs: string[], offerId: string): boolean {
  return refs.includes(offerId) || emailRefs(ctx).includes(offerId);
}

function discountedAmounts(ctx: VerifyContext, refs: string[], base: number): number[] {
  const out: number[] = [];
  for (const s of ofType(ctx, "offer")) {
    if (!refs.includes(s.id) || !s.value.discountPercent) continue;
    const exact = base * (1 - s.value.discountPercent / 100);
    out.push(Math.round(exact), Math.floor(exact), Math.round(exact * 100) / 100);
  }
  return out;
}

const eq = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Property exceptions whose substitute is this feature, for copy that names the tier the exception is limited to
 * (a "$20 food and beverage credit" backed only for the members the exception covers).
 */
function exceptionSubstitutes(ctx: VerifyContext, featureId: string | undefined, tier: string | undefined): Array<SourceOf<"loyalty_perk">> {
  if (!featureId) return [];
  return ofType(ctx, "loyalty_perk").filter(
    (s) =>
      s.value.kind === "property_exception" &&
      s.value.exception?.substitute.featureId === featureId &&
      // With an audience segment set, the eligibility check decides instead of the tier gate (E10).
      (!s.value.tier || tierCovers(tier, s.value.tier) || Boolean(ctx.campaign.audienceSegment)),
  );
}

export function findCandidates(claim: Claim, ctx: VerifyContext): Candidate[] {
  const drafts = draftCandidates(claim, ctx);
  return drafts.map((d) => ({ ...d, assessment: assessSource(d.source, ctx.campaign, ctx.registry.participation) }));
}

export interface PriceComparable {
  source: SourceOf<"rate"> | SourceOf<"offer">;
  /** The lowest price a guest pays under this source (a named offer's discount applied), before mandatory fees. */
  amount: number;
  nights: number;
  /** Every amount at which this source backs the claim: base, all-in with the mandatory fee, discounted. */
  prices: number[];
  sourceValue: string;
}

/**
 * The approved prices a rate or package claim is measured against — the same set value matching uses: a named
 * package's price, else the nightly rates for the room type the sentence names (all rates when it names none).
 * Not filtered by scope or dates; the caller assesses them.
 */
export function priceComparables(claim: Claim, ctx: VerifyContext): PriceComparable[] {
  const v = claim.value;
  if (v.kind !== "money" || (v.role !== "rate" && v.role !== "package")) return [];
  const fee = mandatoryFee(ctx);
  const feeAmt = fee && fee.value.currency === v.currency ? fee.value.amount : 0;
  if (v.role === "package") {
    const pkgs = preferRefs(
      ofType(ctx, "offer").filter((s) => s.value.packagePrice?.currency === v.currency),
      claim.subjectRefs,
    );
    if (pkgs.length) {
      return pkgs.map((s) => {
        const pp = s.value.packagePrice!;
        return {
          source: s,
          amount: pp.amount,
          nights: pp.nights,
          prices: [pp.amount, pp.amount + feeAmt * pp.nights],
          sourceValue: `${formatMoney(pp.amount, pp.currency)} for ${pp.nights === 1 ? "one night" : `${pp.nights} nights`} (${s.value.offerName})`,
        };
      });
    }
  }
  const linked = [...claim.subjectRefs, ...emailRefs(ctx)];
  const allRates = ofType(ctx, "rate").filter((s) => s.value.currency === v.currency);
  const sameRoom = v.roomType ? allRates.filter((s) => roomTypeKey(s.value.roomType) === roomTypeKey(v.roomType!)) : [];
  return (sameRoom.length ? sameRoom : allRates).map((s) => {
    const base = s.value.amount;
    const discounted = discountedAmounts(ctx, linked, base);
    return {
      source: s,
      amount: Math.min(base, ...discounted),
      nights: 1,
      prices: [base, base + feeAmt, ...discounted],
      sourceValue: `${formatMoney(base, s.value.currency)} per night (${s.value.roomType})`,
    };
  });
}

function draftCandidates(claim: Claim, ctx: VerifyContext): Draft[] {
  const v = claim.value;
  const refs = claim.subjectRefs;
  switch (v.kind) {
    case "money": {
      if (v.role === "fee") {
        const feeName = v.feeName ?? "";
        const fees = ofType(ctx, "fee").filter((s) =>
          MANDATORY_FEE_WORDS.test(feeName) || !feeName
            ? s.value.kind !== "optional"
            : s.value.kind === "optional" &&
              s.value.feeName
                .toLowerCase()
                .split(/[\s-]+/)
                .some((word) => word.length >= 3 && !FEE_FILLER.has(word) && feeName.toLowerCase().includes(word)),
        );
        return fees.map((s) => ({
          source: s,
          relation: s.value.kind !== "none" && s.value.currency === v.currency && eq(s.value.amount, v.amount) ? "match" : "mismatch",
          sourceValue:
            s.value.kind === "none"
              ? `No ${s.value.feeName}`
              : `${formatMoney(s.value.amount, s.value.currency)} per ${s.value.per} ${s.value.feeName} (${s.value.kind})`,
          compareKey: `${s.value.kind}:${s.value.amount}`,
        }));
      }
      if (v.role === "credit") {
        const offers: Draft[] = ofType(ctx, "offer")
          .filter((s) => v.featureId && s.value.includes.includes(v.featureId) && namesOffer(ctx, refs, s.id))
          .map((s) => ({ source: s, relation: "match" as const, sourceValue: `${s.value.offerName} includes ${featureById.get(v.featureId!)?.label}` }));
        const substitutes: Draft[] = exceptionSubstitutes(ctx, v.featureId, v.tier).map((s) => {
          const sub = s.value.exception!.substitute;
          return {
            source: s,
            relation: sub.currency === v.currency && eq(sub.amount, v.amount) ? "match" : "mismatch",
            sourceValue: `${s.value.tier ? `${s.value.tier} Elite members: ` : ""}${sub.description} (approved exception)`,
            compareKey: `${sub.amount}`,
          };
        });
        return [...offers, ...substitutes];
      }
      const fee = mandatoryFee(ctx);
      const feeAmt = fee && fee.value.currency === v.currency ? fee.value.amount : 0;
      if (v.role === "package") {
        const pkgs = preferRefs(
          ofType(ctx, "offer").filter((s) => s.value.packagePrice),
          refs,
        ).filter((s) => s.value.packagePrice);
        if (pkgs.length) {
          return pkgs.map((s) => {
            const pp = s.value.packagePrice!;
            const allIn = pp.amount + feeAmt * pp.nights;
            const ok =
              pp.currency === v.currency &&
              (v.qualifier === "total" && feeAmt ? eq(v.amount, allIn) : eq(v.amount, pp.amount) || eq(v.amount, allIn));
            return {
              source: s,
              relation: ok ? "match" : "mismatch",
              sourceValue: `${formatMoney(pp.amount, pp.currency)} for ${pp.nights} nights (${s.value.offerName})`,
              compareKey: `${pp.amount}:${pp.nights}`,
            };
          });
        }
      }
      // Nightly rate (also the fallback for a package price with no package source). When the sentence names a room
      // type, only that room type's rates count: the King price never backs a "Two Queens" claim.
      const linked = [...refs, ...emailRefs(ctx)];
      const allRates = ofType(ctx, "rate");
      const sameRoom = v.roomType ? allRates.filter((s) => roomTypeKey(s.value.roomType) === roomTypeKey(v.roomType!)) : [];
      return (sameRoom.length ? sameRoom : allRates).map((s) => {
        const base = s.value.amount;
        const sameCur = s.value.currency === v.currency;
        let ok: boolean;
        if (v.qualifier === "total" && feeAmt) ok = eq(v.amount, base + feeAmt);
        else ok = eq(v.amount, base) || (feeAmt > 0 && eq(v.amount, base + feeAmt));
        if (!ok) ok = discountedAmounts(ctx, linked, base).some((d) => eq(d, v.amount));
        return {
          source: s,
          relation: sameCur && ok ? "match" : "mismatch",
          sourceValue: `${formatMoney(base, s.value.currency)} per night (${s.value.roomType})`,
          compareKey: `${s.value.amount}`,
        };
      });
    }
    case "no_fee":
      return ofType(ctx, "fee")
        .filter((s) => s.value.kind !== "optional")
        .map((s) => ({
          source: s,
          relation: s.value.kind === "none" ? "match" : "mismatch",
          sourceValue:
            s.value.kind === "none"
              ? `No ${s.value.feeName}`
              : `Mandatory ${s.value.feeName}: ${formatMoney(s.value.amount, s.value.currency)} per ${s.value.per}`,
          compareKey: s.value.kind,
        }));
    case "percent": {
      if (v.bonusPoints) {
        // An elite earning bonus: checked against the tier the copy names, else against every tier.
        const elite = ofType(ctx, "loyalty_perk").filter((s) => s.value.kind === "elite_bonus" && s.value.percent);
        const sameTier = v.tier ? elite.filter((s) => s.value.tier?.toLowerCase() === v.tier!.toLowerCase()) : [];
        return (sameTier.length ? sameTier : elite).map((s) => ({
          source: s,
          relation: eq(s.value.percent!, v.value) ? "match" : "mismatch",
          sourceValue: `${s.value.tier} Elite members earn ${s.value.percent}% bonus points`,
          compareKey: `${s.value.percent}`,
        }));
      }
      const loyalty = ofType(ctx, "loyalty_perk").filter((s) => s.value.kind === "member_discount" && s.value.percent);
      const offers = ofType(ctx, "offer").filter((s) => s.value.discountPercent);
      let pool: Source[];
      if (v.member) pool = loyalty;
      else {
        const refOffers = offers.filter((s) => refs.includes(s.id));
        pool = refOffers.length ? refOffers : [...offers, ...loyalty];
      }
      return pool.map((s) => {
        const pct = s.claimType === "offer" ? s.value.discountPercent! : s.claimType === "loyalty_perk" ? s.value.percent! : 0;
        const name = s.claimType === "offer" ? s.value.offerName : s.claimType === "loyalty_perk" ? s.value.perkName : s.title;
        return {
          source: s,
          relation: eq(pct, v.value) ? "match" : "mismatch",
          sourceValue: `${pct}% off (${name})`,
          compareKey: `${pct}`,
        };
      });
    }
    case "multiplier":
      return preferRefs(
        ofType(ctx, "loyalty_perk").filter((s) => s.value.kind === "points_multiplier"),
        refs,
      ).map((s) => ({
        source: s,
        relation: eq(s.value.multiplier ?? 0, v.value) ? "match" : "mismatch",
        sourceValue: `${s.value.multiplier}X points (${s.value.perkName})`,
        compareKey: `${s.value.multiplier}`,
      }));
    case "points":
      return preferRefs(
        ofType(ctx, "loyalty_perk").filter((s) => s.value.kind === "bonus_points"),
        refs,
      ).map((s) => ({
        source: s,
        relation: eq(s.value.points ?? 0, v.value) ? "match" : "mismatch",
        sourceValue: `${(s.value.points ?? 0).toLocaleString("en-US")} bonus points (${s.value.perkName})`,
        compareKey: `${s.value.points}`,
      }));
    case "mechanic":
      return preferRefs(
        ofType(ctx, "offer").filter((s) => s.value.mechanic),
        refs,
      ).map((s) => ({
        source: s,
        relation: s.value.mechanic === v.value ? "match" : "mismatch",
        sourceValue: `${s.value.mechanic === "third_night_free" ? "Third night free" : "Two-for-one"} (${s.value.offerName})`,
        compareKey: s.value.mechanic,
      }));
    case "feature": {
      if (!v.featureId) return [];
      const fid = v.featureId;
      const label = featureById.get(fid)?.label ?? v.name;
      const out: Draft[] = [];
      // A fact sheet describes only its own hotel: another property's sheet says nothing about this one.
      // Related entries (E9): a general claim ("pool") is answered by any of its kinds (rooftop or indoor pool); a claim
      // about a kind ("rooftop pool") is also contradicted when the sheet says the hotel has none of the general feature.
      const { kinds, parent } = relatedFeatureIds(fid, ctx.registry.features);
      const fits = (a: AmenityFact) => a.available && (!v.complimentary || a.complimentary);
      for (const s of ofType(ctx, "property_fact")) {
        if (s.scope.propertyIds.length && !s.scope.propertyIds.includes(ctx.campaign.propertyId)) continue;
        const related = s.value.amenities.filter(
          (a) => a.featureId === fid || kinds.includes(a.featureId) || (parent !== undefined && a.featureId === parent && !a.available),
        );
        if (!related.length) continue;
        const entry = related.find(fits) ?? related.find((a) => a.featureId === fid) ?? related[0];
        const ok = fits(entry);
        const entryLabel = ctx.registry.features.find((f) => f.id === entry.featureId)?.label ?? label;
        out.push({
          source: s,
          relation: ok ? "match" : "mismatch",
          sourceValue: `${entryLabel}: ${entry.available ? (entry.complimentary ? "available, complimentary" : "available, not complimentary") : "not available"} — ${entry.detail}`,
          compareKey: `${entry.available}:${entry.complimentary}`,
        });
      }
      // A perk claimed "for every guest" can't be backed by a members-only perk or a bookable offer.
      if (v.universal && v.complimentary) return out;
      for (const s of ofType(ctx, "loyalty_perk")) {
        if (s.value.featureId !== fid || s.value.kind === "property_exception") continue;
        // A tier-limited benefit ("Platinum Elite breakfast") backs only copy that names that tier or a higher one —
        // unless the campaign says who it goes to: then the benefit is a candidate and the audience eligibility check
        // decides (E10).
        if (s.value.tier && !tierCovers(v.tier, s.value.tier) && !ctx.campaign.audienceSegment) continue;
        out.push({ source: s, relation: "match", sourceValue: `${s.value.perkName} — ${s.value.conditions}` });
      }
      for (const s of ofType(ctx, "offer")) {
        if (!s.value.includes.includes(fid) || !namesOffer(ctx, refs, s.id)) continue;
        out.push({ source: s, relation: "match", sourceValue: `${s.value.offerName} includes ${label.toLowerCase()}` });
      }
      for (const s of exceptionSubstitutes(ctx, fid, v.tier)) {
        out.push({ source: s, relation: "match", sourceValue: `${s.value.exception!.substitute.description} (approved exception)` });
      }
      return out;
    }
    case "date_range": {
      const claimed = v;
      const windowOf = (s: Source): DateWindow | undefined => (claimed.role === "booking" ? s.bookingWindow : s.stayWindow);
      const datable = ctx.registry.sources.filter(
        (s) => (s.claimType === "offer" || s.claimType === "loyalty_perk" || s.claimType === "rate") && windowOf(s),
      );
      let pool = datable.filter((s) => refs.includes(s.id));
      const inSentence = ctx.sentenceSources?.get(claim.sentenceId) ?? [];
      if (!pool.length) pool = datable.filter((s) => inSentence.includes(s.id));
      if (!pool.length) pool = datable.filter((s) => emailRefs(ctx).includes(s.id));
      if (!pool.length) pool = datable.filter((s) => s.claimType === "rate" || s.claimType === "offer");
      return pool.map((s) => {
        const w = windowOf(s)!;
        const inner = { start: claimed.start ?? w.start, end: claimed.end };
        return {
          source: s,
          relation: windowContains(w, inner) ? "match" : "mismatch",
          sourceValue: `${claimed.role === "booking" ? "Book" : "Stay"} ${formatWindow(w)} (${s.title})`,
          compareKey: `${w.start}/${w.end}`,
        };
      });
    }
    case "offer_ref":
      return ctx.registry.sources
        .filter((s) => refs.includes(s.id))
        .map((s) => ({ source: s, relation: "match", sourceValue: s.title }));
    case "brand_term":
      return ofType(ctx, "brand_rule")
        .filter(
          (s) =>
            s.value.ruleKind === "exclusive_terms" &&
            s.value.terms.some((t) => t.toLowerCase() === v.term.toLowerCase()),
        )
        .map((s) => {
          const exclusiveTo = s.value.ruleKind === "exclusive_terms" ? s.value.exclusiveTo : undefined;
          return {
            source: s,
            relation: exclusiveTo === ctx.campaign.brandId ? "match" : "mismatch",
            sourceValue: `"${v.term}" is exclusive to ${ctx.registry.brands.find((b) => b.id === exclusiveTo)?.name ?? exclusiveTo}`,
          };
        });
    case "retired_term": {
      const term = v.term.toLowerCase();
      return ofType(ctx, "brand_rule")
        .filter((s) => s.value.ruleKind === "retired_terms" && s.value.terms.some((t) => t.term.toLowerCase() === term))
        .map((s) => ({ source: s, relation: "mismatch" as const, sourceValue: `"${v.term}" is no longer in use; the approved name is "${v.replacement}"` }));
    }
    case "restricted_phrase":
    case "link":
    case "placeholder":
      // Judged before candidate matching: legal rules, the link repository, or "the drafter found no source".
      return [];
  }
}
