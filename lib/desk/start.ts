import { scenarios } from "@/data/scenarios";
import { properties } from "@/data/properties";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import { calendarFor } from "./calendar";
import { runDesk, type DeskInput, type DeskResult } from "./engine";
import { nextWorkingDay, outlookOf } from "./view";

/** What a page hands the time desk: the sample emails, the hotels, and one email already checked, for the first paint. */
export const deskExamples = scenarios.map(({ id, title, draft, campaign }) => ({ id, title, draft, campaign }));
export const deskHotels = properties.map(({ id, name, brandId, region }) => ({ id, name, brandId, region }));

export interface DeskOpening {
  example: string;
  input: DeskInput;
  result: DeskResult;
}

const open = (e: { id: string; draft: EmailDraft; campaign: Campaign }): DeskOpening => {
  const input: DeskInput = { draft: e.draft, campaign: e.campaign, writtenFor: e.campaign.sendDate, calendar: calendarFor(e.campaign) };
  return { example: e.id, input, result: runDesk(input) };
};

/** The email that turns: it fails on its planned date and passes whole on a later one, by the date alone. Found by the
 * checks' results, never by a scenario or brand id: among such emails, the one with the most claims that change. */
function findTurning(): (DeskOpening & { turnsOn: string }) | null {
  let best: (DeskOpening & { turnsOn: string; changes: number }) | null = null;
  for (const e of deskExamples) {
    const opening = open(e);
    const { stuck, works } = outlookOf(opening.result.claims);
    const changes = opening.result.counts.CLARIFY + opening.result.counts.ESCALATE;
    const turnsOn = nextWorkingDay(works, e.campaign.sendDate);
    if (stuck.length || !changes || !turnsOn || turnsOn < e.campaign.sendDate || changes <= (best?.changes ?? 0)) continue;
    best = { ...opening, turnsOn, changes };
  }
  return best && { example: best.example, input: best.input, result: best.result, turnsOn: best.turnsOn };
}

let turning: ReturnType<typeof findTurning> | undefined;
export const turningOpening = () => (turning === undefined ? (turning = findTurning()) : turning);
export const firstOpening = () => open(deskExamples[0]);
