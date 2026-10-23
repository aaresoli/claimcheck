import { defaultOwnerFor, findProperty, type Registry } from "@/lib/domain/registry";
import type { Campaign, EmailDraft, RequiredElement } from "@/lib/domain/schemas";
import { legalRuleSet } from "./legal";

/**
 * Email-level checks: requirements that apply to the message as a whole rather than to one claim. The region's legal
 * rule set says which elements every commercial email must contain (e.g., an opt-out and the sender's postal address
 * under US CAN-SPAM); the brand pack adds its own required elements (e.g., a terms reference). Pure and deterministic.
 * A failing check blocks approval exactly like an unresolved claim.
 */
export interface EmailCheck {
  /** Required-element id ("unsubscribe", "footer", "terms"). */
  id: string;
  label: string;
  status: "pass" | "fail";
  detail: string;
  /** Who requires it: a legal rule for the campaign's region, or the brand standard. */
  basis: "legal" | "brand";
  /** The legal rule or brand standard that requires the element. */
  sourceIds: string[];
  ownerId: string;
}

const present = (el: RequiredElement, text: string) => el.patterns.some((p) => new RegExp(p, "i").test(text));

export function emailChecks(draft: EmailDraft, campaign: Campaign, registry: Registry): EmailCheck[] {
  const brand = registry.brands.find((b) => b.id === campaign.brandId);
  const elements = brand?.requiredElements ?? [];
  const text = [draft.subject, draft.preheader, draft.body].join("\n");
  const model = findProperty(campaign.propertyId, registry)?.operatingModel;
  const out = new Map<string, EmailCheck>();

  for (const rule of legalRuleSet(campaign.region, campaign, registry)) {
    if (rule.value.ruleKind !== "email_requirements") continue;
    for (const id of rule.value.requires) {
      const el = elements.find((e) => e.id === id);
      if (!el) continue;
      const prior = out.get(id);
      if (prior) {
        prior.sourceIds.push(rule.id);
        continue;
      }
      const ok = present(el, text);
      out.set(id, {
        id,
        label: el.label,
        status: ok ? "pass" : "fail",
        detail: ok ? `Present. Required by ${rule.title.split(" — ")[0]}.` : `Missing. ${rule.value.summary}`,
        basis: "legal",
        sourceIds: [rule.id],
        ownerId: rule.ownerId,
      });
    }
  }

  // The brand standard's own required elements (those no legal rule already covers).
  const standard = registry.sources.find(
    (s) => s.claimType === "brand_rule" && s.value.ruleKind === "voice_and_assets" && brand && s.scope.brandIds.includes(brand.id),
  );
  for (const el of elements) {
    if (out.has(el.id)) continue;
    const ok = present(el, text);
    out.set(el.id, {
      id: el.id,
      label: el.label,
      status: ok ? "pass" : "fail",
      detail: ok ? `Present. Required by the ${brand?.name} email standard.` : `Missing. Every ${brand?.name} email must include it (brand standard).`,
      basis: "brand",
      sourceIds: standard ? [standard.id] : [],
      ownerId: standard?.ownerId ?? defaultOwnerFor("brand_rule", model),
    });
  }
  return [...out.values()];
}

/** Email-level checks that fail (each one blocks approval like an unresolved claim). */
export function failingEmailChecks(checks: EmailCheck[]): EmailCheck[] {
  return checks.filter((c) => c.status === "fail");
}
