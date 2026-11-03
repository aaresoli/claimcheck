"use server";

import { z } from "zod";
import { staticRegistry } from "@/lib/domain/registry";
import { rolloutCheck, type RolloutCheckResult } from "@/lib/review/rollout";
import { AudienceSegment, DateWindow, ISODate } from "@/lib/domain/schemas";

const RolloutInputSchema = z.object({
  template: z.object({
    subject: z.string().max(500, "Subject must be 500 characters or fewer"),
    preheader: z.string().max(500, "Preheader must be 500 characters or fewer"),
    body: z.string().max(50000, "Body must be 50,000 characters or fewer"),
  }),
  base: z.object({
    sendDate: ISODate,
    bookingWindow: DateWindow,
    stayWindow: DateWindow,
    audience: z.string().max(1000),
    audienceSegment: AudienceSegment.optional(),
    offerIntent: z.string().max(1000),
  }),
  propertyIds: z
    .array(z.string())
    .min(1, "At least one hotel must be selected")
    .max(20, "Maximum of 20 properties allowed")
    .refine(
      (ids) => {
        const validIds = new Set(staticRegistry.properties.map((p) => p.id));
        return ids.every((id) => validIds.has(id));
      },
      { message: "All property IDs must exist in the registry" },
    ),
});

export type RolloutActionInput = z.infer<typeof RolloutInputSchema>;

/**
 * Server action to run a rollout check across multiple hotels.
 * Validates input length caps and property existence in the registry.
 * Does not write runtime state and never sends email.
 */
export async function rolloutAction(input: unknown): Promise<RolloutCheckResult> {
  const parsed = RolloutInputSchema.parse(input);
  return rolloutCheck({
    template: parsed.template,
    base: parsed.base,
    propertyIds: parsed.propertyIds,
    registry: staticRegistry,
  });
}
