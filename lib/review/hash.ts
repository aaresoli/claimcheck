import { createHash } from "node:crypto";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";

/** Server-side hashing for hash-locked approval (F14). */

/** SHA-256 (hex) of exactly the text that would be sent: subject, preheader and body. */
export function textHash(draft: EmailDraft): string {
  return createHash("sha256").update(JSON.stringify([draft.subject, draft.preheader, draft.body])).digest("hex");
}

/** Stable key for the campaign a check ran against (dates, hotel, region, audience segment…). */
export function campaignKey(campaign: Campaign): string {
  const c = campaign;
  const fields: unknown[] = [c.brandId, c.propertyId, c.region, c.audience, c.offerIntent, c.sendDate, c.bookingWindow.start, c.bookingWindow.end, c.stayWindow.start, c.stayWindow.end];
  // The segment changes verdicts (E10), so a check for one segment must not approve the email for another. Campaigns
  // without one keep their earlier key.
  if (c.audienceSegment) fields.push(c.audienceSegment.kind, c.audienceSegment.minTier ?? null);
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}
