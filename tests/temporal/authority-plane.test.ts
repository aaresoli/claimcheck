import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { addDays, windowDays } from "@/lib/dates";
import { staticRegistry as registry } from "@/lib/domain/registry";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import { loadCorpus } from "@/lib/eval/corpus";
import { extractClaims } from "@/lib/extract";
import { authorityPlane, nearestCleanDates, planeAt } from "@/lib/temporal/authority-plane";
import { verifyClaims } from "@/lib/verify/verify";

const rangeOf = (c: Campaign) => ({ start: addDays(c.sendDate, -45), end: addDays(c.stayWindow.end, 60) });
const planeOf = (draft: EmailDraft, campaign: Campaign) => {
  const claims = extractClaims(draft, { campaign, registry });
  return { claims, plane: authorityPlane(claims, campaign, registry, rangeOf(campaign)) };
};
const failing = (claims: ReturnType<typeof extractClaims>, campaign: Campaign, sendDate: string, stayStart: string) => {
  const stayWindow = { start: stayStart, end: addDays(stayStart, windowDays(campaign.stayWindow) - 1) };
  return verifyClaims(claims, { ...campaign, sendDate, stayWindow }, registry).flatMap((v, i) => (v.result === "PASS" ? [] : [i]));
};
const byId = (id: string) => scenarios.find((s) => s.id === id)!;

describe("authority plane (send date × stay period)", () => {
  it("is exact: every rectangle agrees with judging single days one by one", () => {
    const emails = [...scenarios.map((s) => ({ draft: s.draft, campaign: s.campaign })), ...loadCorpus("holdout-p").slice(0, 10).map((x) => ({ draft: x.email.email, campaign: x.email.campaign }))];
    let points = 0;
    emails.forEach(({ draft, campaign }, k) => {
      const { claims, plane } = planeOf(draft, campaign);
      const { start, end } = rangeOf(campaign);
      const days = windowDays({ start, end });
      // A fixed low-discrepancy walk over the plane, so the same days are compared on every run.
      for (let i = 0; i < 90; i++) {
        const send = addDays(start, Math.floor(((i * 0.7548776662 + k * 0.31) % 1) * days));
        const stay = addDays(start, Math.floor(((i * 0.569840291 + k * 0.17) % 1) * days));
        const cell = planeAt(plane, send, stay);
        if (!cell) continue;
        points++;
        expect(cell, `send ${send}, stay from ${stay}`).toEqual(failing(claims, campaign, send, stay));
      }
    });
    expect(points).toBeGreaterThan(900);
  });

  it("needs far fewer verifier runs than days", () => {
    const { draft, campaign } = byId("w-holiday-clean");
    const { plane } = planeOf(draft, campaign);
    const days = windowDays(rangeOf(campaign));
    expect(plane.evaluations * 20).toBeLessThan(days * days);
  });

  it("covers the range with no gaps, holds no send after booking closes, and marks stays that end before the send", () => {
    const { draft, campaign } = byId("w-holiday-clean");
    const { plane } = planeOf(draft, campaign);
    for (const runs of [plane.sends, plane.stays]) runs.slice(1).forEach((r, i) => expect(r.start).toBe(addDays(runs[i].end, 1)));
    expect(plane.sends.at(-1)!.end).toBe(campaign.bookingWindow.end);
    expect(planeAt(plane, addDays(campaign.bookingWindow.end, 1), campaign.stayWindow.start)).toBeUndefined();
    expect(planeAt(plane, campaign.bookingWindow.end, rangeOf(campaign).start)).toBeNull();
  });

  it("finds the nearest clean dates: the flash sale scheduled too early moves to its first publishable day", () => {
    const { draft, campaign } = byId("w-black-friday-early");
    const { claims, plane } = planeOf(draft, campaign);
    const nearest = nearestCleanDates(plane, campaign)!;
    expect(nearest).toEqual({ sendDate: "2026-11-27", stayWindow: campaign.stayWindow, movedDays: 3 });
    expect(failing(claims, campaign, nearest.sendDate, nearest.stayWindow.start)).toEqual([]);
  });

  it("keeps a clean campaign where it is, and leaves claims no date can fix out of the search", () => {
    const clean = byId("w-holiday-clean");
    expect(nearestCleanDates(planeOf(clean.draft, clean.campaign).plane, clean.campaign)?.movedDays).toBe(0);
    const { draft, campaign } = byId("w-destination-fee");
    const { plane } = planeOf(draft, campaign);
    expect(plane.never.length).toBeGreaterThan(0);
    expect(nearestCleanDates(plane, campaign)?.movedDays).toBe(0);
  });
});
