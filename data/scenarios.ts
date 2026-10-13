import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import { CITY } from "./config";

/**
 * One-click demo scenarios for the review workspace. Drafts are written for the demo (not taken from the
 * test corpus) and show each verdict path. SAMPLE data.
 */
export interface Scenario {
  id: string;
  title: string;
  summary: string;
  expect: string;
  campaign: Campaign;
  draft: EmailDraft;
}

const wFooter = `W ${CITY} · 100 Harbor Street, ${CITY}\nRates and offers subject to availability. Terms apply.\nUnsubscribe | Manage preferences`;
const cyFooter = `Courtyard ${CITY} Downtown · 250 Market Avenue, ${CITY}\nOffers subject to availability; terms and conditions apply.\nUnsubscribe | Manage preferences`;
const lisFooter = "Courtyard Lisbon Sample · 12 Rua Exemplo, Lisbon\nSubject to availability. Terms and conditions apply.\nUnsubscribe";

export const scenarios: Scenario[] = [
  {
    id: "w-holiday-clean",
    title: "W holiday weekend — clean",
    summary: "Every claim is backed by a current, approved, in-scope source.",
    expect: "All PASS",
    campaign: {
      brandId: "w-hotels",
      propertyId: "w-riverton",
      region: "US",
      audience: "Marriott Bonvoy members, leisure",
      offerIntent: "Holiday Weekend Takeover — 20% off holiday weekends",
      sendDate: "2026-11-10",
      bookingWindow: { start: "2026-11-10", end: "2026-12-15" },
      stayWindow: { start: "2026-12-18", end: "2027-01-03" },
    },
    draft: {
      subject: "Holidays, turned all the way up",
      preheader: "Holiday Weekend Takeover: 20% off at W Riverton.",
      body: `Skip the quiet holiday. Make it a takeover.\n\nThe Holiday Weekend Takeover is live: 20% off two-night weekends for stays December 18 – January 3, with a welcome cocktail waiting when you walk in.\n\nSpend the day at the heated rooftop pool, then let the W Lounge take it from there. Need a last-minute table? Our Whatever/Whenever team has you.\n\nMarriott Bonvoy members earn double points on every holiday stay. Book by December 15.\n\n${wFooter}`,
    },
  },
  {
    id: "cy-december-rates",
    title: "Courtyard business promo — December rates not set",
    summary: "The December rate is still a draft, so the price can't be confirmed yet.",
    expect: "CLARIFY → owner approves → PASS",
    campaign: {
      brandId: "courtyard",
      propertyId: "courtyard-riverton-downtown",
      region: "US",
      audience: "Business travelers",
      offerIntent: "Work Week Ready — early December business stays",
      sendDate: "2026-11-05",
      bookingWindow: { start: "2026-11-05", end: "2026-12-10" },
      stayWindow: { start: "2026-12-01", end: "2026-12-17" },
    },
    draft: {
      subject: "Early December business travel, simplified",
      preheader: "King rooms at $149 per night, plus 15% off weeknights.",
      body: `Wrapping up the year with meetings in ${CITY}? We'll keep it simple.\n\nKing rooms are $149 per night for your December trip. Save 15% on weeknight stays with Work Week Ready.\n\nEvery room comes with free Wi-Fi, and our 24-hour fitness center is there when you need a reset. Grab breakfast at The Bistro before your first meeting.\n\nMarriott Bonvoy members earn 1,000 bonus points per stay.\n\n${cyFooter}`,
    },
  },
  {
    id: "w-destination-fee",
    title: "W November rooms — destination fee missing",
    summary: "A nightly price at a hotel with a mandatory fee, without the all-in total.",
    expect: "ESCALATE → apply fix → PASS",
    campaign: {
      brandId: "w-hotels",
      propertyId: "w-riverton",
      region: "US",
      audience: "Marriott Bonvoy members, Riverton metro",
      offerIntent: "November weekend rooms",
      sendDate: "2026-10-20",
      bookingWindow: { start: "2026-10-20", end: "2026-11-20" },
      stayWindow: { start: "2026-11-07", end: "2026-11-22" },
    },
    draft: {
      subject: "November weekends at W Riverton",
      preheader: "Wonderful King rooms from $289 per night.",
      body: `Weekends were made for this.\n\nWonderful King rooms start at $289 per night this November. Check in, drop your bags and head up to the heated rooftop pool.\n\nSaturday nights belong to Winter WET Deck Sessions, with live DJ sets and a welcome cocktail for every hotel guest.\n\nMembers save 10% with the Member Rate. Book by November 20.\n\n${wFooter}`,
    },
  },
  {
    id: "w-pool-party",
    title: "W pool party — perk not offered",
    summary: "Promises a free cabana and free valet that no approved source backs.",
    expect: "CLARIFY + ESCALATE",
    campaign: {
      brandId: "w-hotels",
      propertyId: "w-riverton",
      region: "US",
      audience: "Marriott Bonvoy members, Riverton metro",
      offerIntent: "Winter WET Deck Sessions pool party",
      sendDate: "2026-10-20",
      bookingWindow: { start: "2026-10-20", end: "2026-11-20" },
      stayWindow: { start: "2026-11-07", end: "2026-11-22" },
    },
    draft: {
      subject: "The pool party moves upstairs",
      preheader: "Winter WET Deck Sessions, every Saturday this November.",
      body: `Heated water. Cold drinks. A DJ who reads the room.\n\nWinter WET Deck Sessions take over the rooftop every Saturday, with live DJ sets on the WET Deck and a welcome cocktail for hotel guests.\n\nBook the night and your cabana is complimentary, plus free valet parking all weekend.\n\nWonderful King rooms are $289 per night — $324 per night total, including the $35 nightly destination fee.\n\n${wFooter}`,
    },
  },
  {
    id: "eu-guarantee",
    title: "EU price guarantee",
    summary: "A price guarantee in an EU market always needs Legal review.",
    expect: "ESCALATE (legal rule)",
    campaign: {
      brandId: "courtyard",
      propertyId: "courtyard-lisbon-sample",
      region: "EU",
      audience: "Leisure travelers, EU",
      offerIntent: "Winter City Break",
      sendDate: "2026-11-05",
      bookingWindow: { start: "2026-11-05", end: "2026-12-10" },
      stayWindow: { start: "2026-12-01", end: "2026-12-20" },
    },
    draft: {
      subject: "Lisbon in December, for less",
      preheader: "Winter City Break: 15% off stays of two nights or more.",
      body: `Trade grey skies for Lisbon light. Book a Winter City Break and save 15% on stays of two nights or more.\n\nKing rooms are €129 per night, and when you book direct it's the lowest price guaranteed.\n\nStart the day with breakfast at The Bistro, stay connected with free Wi-Fi, and fit in a workout at the fitness center.\n\n${lisFooter}`,
    },
  },
];
