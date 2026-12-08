import type { ScenarioEdit } from "@/lib/review/staleness";

/**
 * Marketer edits for the live one-run demo (DEMO_SCRIPT): after a clean check of a generated draft (no scenario
 * chosen), the Check step offers "Simulate the edit" with the first edit whose anchor sentence is in the draft. One
 * edit adds four risky lines, one per control: an elite perk promised to every member (audience), a room price without
 * its mandatory fee (legal total price), free valet (contradicts the property record) and a bonus-points offer that is
 * not valid on these dates (temporal authority).
 *
 * Keyed by hotel. Each anchor is a sentence the drafter writes for that hotel's default campaign: the first for the
 * local model's draft, the second for the template draft (rules-only mode). The lines go in as their own paragraph
 * after the anchor; that placement was walked through in both modes. If no anchor is in the draft, no button appears
 * and the presenter pastes the lines instead. SAMPLE data.
 */
const W_RIVERTON_LINES =
  "As a Marriott Bonvoy member, you will also enjoy 2 pm late checkout. Rooms from $289 per night. Valet parking is free all weekend. Earn 1,000 bonus points on every stay.";

const LABEL = "adds four lines (late checkout for every member, a room price, free valet and bonus points)";

export const liveEdits: Record<string, ScenarioEdit[]> = {
  "w-riverton": [
    { label: LABEL, after: "Standard Wi-Fi for members.", insert: `\n\n${W_RIVERTON_LINES}` },
    { label: LABEL, after: "Our Whatever/Whenever service is on it.", insert: `\n\n${W_RIVERTON_LINES}` },
  ],
};

export function liveEditsFor(propertyId: string): ScenarioEdit[] {
  return liveEdits[propertyId] ?? [];
}
