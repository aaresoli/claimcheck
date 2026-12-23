import { describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { addDays } from "@/lib/dates";
import { calendarFor, scaleOf, ticksOf } from "@/lib/desk/calendar";
import { runDesk, type DeskInput } from "@/lib/desk/engine";
import { decodeDesk, encodeDesk } from "@/lib/desk/share";
import { deskHotels, turningOpening } from "@/lib/desk/start";
import { carryRange, followClaim, nextWorkingDay, outlookOf, verdictAt } from "@/lib/desk/view";

const inputFor = (id: string): DeskInput => {
  const { draft, campaign } = scenarios.find((s) => s.id === id)!;
  return { draft, campaign, writtenFor: campaign.sendDate, calendar: calendarFor(campaign) };
};

describe("desk view", () => {
  it("agrees with the engine about which send dates work, for every sample email", () => {
    for (const { id } of scenarios) {
      const input = inputFor(id);
      const r = runDesk(input);
      const { stuck, works } = outlookOf(r.claims);
      expect(stuck.length, id).toBe(r.stuck);
      if (stuck.length === r.claims.length) {
        // No date fixes anything, so the desk offers none.
        expect(works, id).toEqual([]);
        continue;
      }
      const now = works.find((w) => w.start <= input.campaign.sendDate && input.campaign.sendDate <= w.end) ?? null;
      expect(now, id).toEqual(r.works);
      const next = nextWorkingDay(works, input.campaign.sendDate);
      if (!r.works) expect(next, id).toBe(r.next ? (r.next.start > input.campaign.sendDate ? r.next.start : r.next.end) : null);
      for (const w of works) for (const c of r.claims) if (!stuck.includes(c)) expect(verdictAt(c, w.start)).toBe("PASS");
    }
  });

  it("opens on an email that turns by its date alone", () => {
    const turning = turningOpening()!;
    expect(turning.result.counts.CLARIFY + turning.result.counts.ESCALATE).toBeGreaterThan(0);
    const moved = runDesk({ ...turning.input, campaign: { ...turning.input.campaign, sendDate: turning.turnsOn } });
    expect(moved.counts.PASS).toBe(moved.claims.length);
    const eve = runDesk({ ...turning.input, campaign: { ...turning.input.campaign, sendDate: addDays(turning.turnsOn, -1) } });
    expect(eve.counts.PASS).toBeLessThan(eve.claims.length);
  });

  it("carries a claim's place through an edit, and drops a claim the edit touched", () => {
    const before = "King rooms from $289. The pool is heated.";
    const pool = { start: 26, end: 30 };
    const price = { start: 16, end: 20 };
    const at = (text: string, r: { start: number; end: number } | null) => r && text.slice(r.start, r.end);
    const longer = "Big King rooms from $289. The pool is heated.";
    expect(at(longer, carryRange(before, longer, pool))).toBe("pool");
    expect(at(longer, carryRange(before, longer, price))).toBe("$289");
    const cheaper = "King rooms from $189. The pool is heated.";
    expect(carryRange(before, cheaper, price)).toBeNull();
    expect(at(cheaper, carryRange(before, cheaper, pool))).toBe("pool");
    expect(carryRange(before, "", pool)).toBeNull();
    expect(carryRange(before, before, pool)).toBe(pool);
  });

  it("keeps the selected claim through an edit before it, and lets it go when it is edited away", () => {
    const input = inputFor("w-holiday-clean");
    const before = runDesk(input);
    const claim = before.claims.filter((c) => c.part === "body").at(-1)!;
    const edited = (body: string) => runDesk({ ...input, draft: { ...input.draft, body } });
    const longer = edited(`Hello there. ${input.draft.body}`);
    const now = longer.claims.find((c) => c.id === followClaim(claim.id, before, longer))!;
    expect([now.text, now.start]).toEqual([claim.text, claim.start + 13]);
    expect(followClaim(claim.id, before, edited(input.draft.body.slice(0, claim.start)))).toBeNull();
    expect(followClaim(claim.id, before, before)).toBe(claim.id);
    expect(followClaim(null, before, before)).toBeNull();
  });

  it("lays every day of the calendar inside its width, in order", () => {
    const scale = scaleOf({ start: "2026-10-20", end: "2026-12-08" });
    expect([scale.days, scale.left(scale.start), scale.right(scale.end)]).toEqual([50, 0, 100]);
    expect(scale.left("2025-01-01")).toBe(0);
    expect(scale.right("2030-01-01")).toBe(100);
    for (let i = 0; i < scale.days; i++) expect(scale.index(scale.dateAt(i))).toBe(i);
    expect(ticksOf(scale).filter((t) => t.kind === "month").map((t) => t.label)).toEqual(["October", "November", "December"]);
    // A month that starts at the right edge gets its line but not its name.
    expect(ticksOf(scaleOf({ start: "2026-10-20", end: "2026-12-03" })).filter((t) => t.kind === "month").map((t) => t.label)).toEqual(["October", "November", undefined]);
  });
});

describe("a desk as a link", () => {
  it("comes back as it was", async () => {
    const input = { ...inputFor("w-upgrade-wrong-audience"), whatIf: { retired: ["A"], amounts: { B: 319 }, ends: { C: { publish: "2026-11-01" } } } };
    const hash = await encodeDesk(input);
    expect(hash).toMatch(/^#desk=[\w-]+$/);
    expect(await decodeDesk(hash, deskHotels)).toEqual(input);
  });

  const pack = (state: unknown) => encodeDesk(state as DeskInput);
  it("is refused when it is damaged, names an unknown hotel, or holds dates that are not dates", async () => {
    const good = inputFor("w-holiday-clean");
    for (const hash of ["", "#other", "#desk=", "#desk=%%%", "#desk=AAAA", (await pack(good)).slice(0, 60)]) expect(await decodeDesk(hash, deskHotels)).toBeNull();
    const change = (campaign: object) => pack({ ...good, campaign: { ...good.campaign, ...campaign } });
    for (const bad of [{ propertyId: "nowhere" }, { sendDate: "soon" }, { sendDate: "2026-13-45" }, { stayWindow: { start: "2026-12-30", end: "2026-12-01" } }, { bookingWindow: null }])
      expect(await decodeDesk(await change(bad), deskHotels), JSON.stringify(bad)).toBeNull();
    expect(await decodeDesk(await pack({ ...good, draft: { ...good.draft, body: "x".repeat(20_001) } }), deskHotels)).toBeNull();
  });

  it("takes the brand and region from the hotel, never from the link, and keeps only sound record changes", async () => {
    const good = inputFor("w-holiday-clean");
    const back = await decodeDesk(
      await pack({ ...good, campaign: { ...good.campaign, brandId: "other", region: "MOON", audienceSegment: { kind: "min_tier", minTier: "King" } }, whatIf: { retired: [1, "A"], amounts: { B: "9", C: -4, D: 12 }, ends: { E: { publish: "x" }, F: 3 } } }),
      deskHotels,
    );
    expect([back!.campaign.brandId, back!.campaign.region]).toEqual([good.campaign.brandId, good.campaign.region]);
    expect(back!.campaign.audienceSegment).toBeUndefined();
    expect(back!.whatIf).toEqual({ retired: ["A"], amounts: { D: 12 }, ends: {} });
  });
});
