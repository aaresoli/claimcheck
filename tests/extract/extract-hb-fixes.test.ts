import { describe, expect, it } from "vitest";
import { extractPart } from "@/lib/extract";
import { featureByHeadNoun } from "@/lib/extract/families";
import { features } from "@/data/features";
import type { Claim, NormalizedValue } from "@/lib/domain/schemas";
import { wHoliday } from "../helpers";

const ex = (text: string, campaign = wHoliday) => extractPart(text, "body", { campaign });
const only = <K extends NormalizedValue["kind"]>(claims: Claim[], kind: K) =>
  claims.filter((c) => c.value.kind === kind).map((c) => ({ text: c.text, value: c.value as Extract<NormalizedValue, { kind: K }> }));

describe("Holdout-B fixes: 'X is free' + head-noun feature matching", () => {
  it("'X is/are free' after a lexicon feature, with a qualified universal tail", () => {
    const f = only(ex("Need a lift? Our car service is free for all W guests."), "feature");
    expect(f[0].value).toMatchObject({ featureId: "airport_shuttle", complimentary: true, universal: true });
  });

  it("'X … is included' with modifiers between the feature and the cue", () => {
    const f = only(ex("A town car to and from the station is included."), "feature");
    expect(f[0].value).toMatchObject({ featureId: "airport_shuttle", complimentary: true });
  });

  it("'X is on us' for things outside the lexicon stays a generic (unsourced) free claim", () => {
    const f = only(ex("The minibar is on us."), "feature");
    expect(f).toHaveLength(1);
    expect(f[0].value).toMatchObject({ featureId: null, name: "minibar", complimentary: true });
  });

  it("does not treat taxes/fees 'included' as a perk", () => {
    expect(only(ex("Taxes are included."), "feature")).toHaveLength(0);
  });

  it("synonyms and head nouns map to the right feature", () => {
    expect(only(ex("Enjoy complimentary high-speed internet."), "feature")[0].value.featureId).toBe("wifi");
    expect(only(ex("Plus a complimentary drink on arrival."), "feature")[0].value.featureId).toBe("welcome_drink");
    expect(featureByHeadNoun("fiber internet", features)?.id).toBe("wifi");
    expect(featureByHeadNoun("craft cocktails", features)?.id).toBe("welcome_drink");
    expect(featureByHeadNoun("concierge service", features)).toBeUndefined();
  });
});

describe("Holdout-B fixes: superlative / comparison patterns and total-price cues", () => {
  const restricted = (t: string) => only(ex(t), "restricted_phrase").map((x) => x.value.category);
  it("price superlative + a few words + place", () => {
    expect(restricted("It's the cheapest suite package anywhere in Riverton.")).toContain("superlative");
    expect(restricted("The lowest-priced weekend escape in town.")).toContain("superlative");
  });
  it("-est adjective + venue + place", () => {
    expect(restricted("Dance on the coolest terrace bar in the city.")).toContain("superlative");
    expect(restricted("Every guest in the city loves it.")).toHaveLength(0);
  });
  it("beat / undercut / cheaper than + any|every|all + competitor", () => {
    expect(restricted("Our rooms undercut every booking website.")).toContain("comparison");
    expect(restricted("We beat all online travel agencies on price.")).toContain("comparison");
    expect(restricted("Rates run cheaper here than on Booking.com or any other travel site.")).toContain("comparison");
    expect(restricted("No other property downtown has better rates.")).toContain("comparison");
  });
  it("money-back guarantee phrasing", () => {
    expect(restricted("Love it or get your money back.")).toContain("guarantee");
  });
  it("'all-in at $X' / 'total for just $X' are totals; 'from just $X' is a from-price", () => {
    expect(only(ex("Two nights, all-in at $869."), "money")[0].value.qualifier).toBe("total");
    expect(only(ex("The total for just $499."), "money")[0].value.qualifier).toBe("total");
    expect(only(ex("Rooms from just $159 per night."), "money")[0].value.qualifier).toBe("from");
  });
});
