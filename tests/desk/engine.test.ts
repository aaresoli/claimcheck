import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { addDays } from "@/lib/dates";
import { staticRegistry as registry } from "@/lib/domain/registry";
import { calendarFor } from "@/lib/desk/calendar";
import { applyWhatIf, runDesk, runDeskPlane, type DeskInput } from "@/lib/desk/engine";
import { checkEmail } from "@/lib/pipeline";

const byId = (id: string) => scenarios.find((s) => s.id === id)!;
const inputFor = (id: string, over: Partial<DeskInput> = {}): DeskInput => {
  const { draft, campaign } = byId(id);
  return { draft, campaign, writtenFor: campaign.sendDate, calendar: calendarFor(campaign), ...over };
};

describe("time desk engine", () => {
  it.each(scenarios.map((s) => [s.id] as const))("%s: gives the verdicts the product's own check gives", (id) => {
    const { draft, campaign } = byId(id);
    const { claims, verdicts } = checkEmail(draft, campaign, registry);
    expect(runDesk(inputFor(id)).claims.map((c) => [c.text, c.verdict, c.reason])).toEqual(claims.map((c, i) => [c.text, verdicts[i].result, verdicts[i].reasonCode]));
  });

  it.each(scenarios.map((s) => [s.id] as const))("%s: reports the email-level gaps the product's own check reports", (id) => {
    const { draft, campaign } = byId(id);
    const failed = checkEmail(draft, campaign, registry).emailChecks.filter((c) => c.status === "fail");
    expect(runDesk(inputFor(id)).missing.map((m) => m.id)).toEqual(failed.map((c) => c.id));
  });

  it("draws strips that agree with moving the send date there, and cover the calendar up to the end of booking", () => {
    for (const id of ["w-black-friday-early", "w-holiday-clean", "cy-december-rates"]) {
      const input = inputFor(id);
      const base = runDesk(input);
      const last = [input.calendar.end, input.campaign.bookingWindow.end].sort()[0];
      for (let day = input.calendar.start; day <= last; day = addDays(day, 9)) {
        const moved = runDesk({ ...input, campaign: { ...input.campaign, sendDate: day } });
        base.claims.forEach((c, i) => {
          const run = c.strip.find((r) => r.start <= day && day <= r.end);
          expect(run?.verdict, `${id}, ${c.text}, ${day}`).toBe(moved.claims[i].verdict);
        });
      }
      for (const c of base.claims) expect([c.strip[0].start, c.strip.at(-1)!.end]).toEqual([input.calendar.start, last]);
    }
  });

  it("keeps a yearless deadline in the year it was written for while the send date moves", () => {
    const input = inputFor("w-destination-fee");
    const stated = (sendDate: string) => runDesk({ ...input, campaign: { ...input.campaign, sendDate } }).claims.map((c) => c.id);
    expect(stated("2026-11-19")).toEqual(stated("2026-10-20"));
  });

  it("tries out a change to an approved record without touching the registry", () => {
    const input = inputFor("w-holiday-clean");
    const before = structuredClone(registry.sources);
    const clean = runDesk(input);
    const claim = clean.claims.find((c) => c.verdict === "PASS" && c.sources[0]?.windows.some((w) => w.name === "publish"))!;
    const source = claim.sources[0];

    const retired = runDesk({ ...input, whatIf: { retired: [source.id] } });
    expect(retired.claims.find((c) => c.id === claim.id)!.verdict).not.toBe("PASS");

    const lapsed = runDesk({ ...input, whatIf: { ends: { [source.id]: { publish: addDays(input.campaign.sendDate, -1) } } } });
    const after = lapsed.claims.find((c) => c.id === claim.id)!;
    expect(after.verdict).not.toBe("PASS");
    expect(registry.sources).toEqual(before);
  });

  it("moves a rate with the record: the price the copy states no longer matches", () => {
    const input = inputFor("w-destination-fee");
    const desk = runDesk(input);
    const priced = desk.claims.flatMap((c) => c.sources).find((s) => s.amount)!;
    const raised = runDesk({ ...input, whatIf: { amounts: { [priced.id]: priced.amount!.value + 41 } } });
    expect(raised.claims.map((c) => c.reason)).not.toEqual(desk.claims.map((c) => c.reason));
  });

  it("never lets a window end before it starts, and leaves the registry alone when nothing is changed", () => {
    const s = registry.sources.find((x) => x.bookingWindow)!;
    const changed = applyWhatIf(registry, { ends: { [s.id]: { booking: "2000-01-01" } } }).sources.find((x) => x.id === s.id)!;
    expect(changed.bookingWindow).toEqual({ start: s.bookingWindow!.start, end: s.bookingWindow!.start });
    expect(applyWhatIf(registry, { retired: [], ends: {}, amounts: {} })).toBe(registry);
  });

  it("finds the dates that work, and shows a calendar that holds the whole campaign", () => {
    const input = inputFor("w-black-friday-early");
    expect(runDeskPlane(input).nearest).toMatchObject({ sendDate: "2026-11-27", movedDays: 3 });
    expect(runDesk(input).next?.start).toBe("2026-11-27");
    for (const { campaign } of scenarios) {
      const c = calendarFor(campaign);
      expect(c.start < campaign.sendDate && campaign.bookingWindow.end <= c.end).toBe(true);
      const whole = calendarFor(campaign, "campaign");
      expect(whole.start.endsWith("-01") && addDays(whole.end, 1).endsWith("-01") && whole.start <= c.start && c.end <= whole.end).toBe(true);
    }
  });

  it("answers fast enough to follow a dragged date", () => {
    const input = inputFor("w-black-friday-early");
    runDesk(input);
    const best = Math.min(...Array.from({ length: 5 }, () => runDesk(input).ms));
    expect(best).toBeLessThan(400);
  });
});
