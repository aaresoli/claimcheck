import { formatApprovedDate, weekdayName } from "@/lib/dates";

/** The front page's opening words. The weekdays are read off the check of the email below them, so they are true or they change. */
export function Opening({ planned, turnsOn }: { planned: string; turnsOn?: string }) {
  return (
    <>
      <h1 className="max-w-4xl font-display text-[2rem] leading-[1.08] text-ink sm:text-[2.875rem]">
        {turnsOn ? `This email is wrong on ${weekdayName(planned)} and right on ${weekdayName(turnsOn)}.` : "An email can be true on one day and false on the next."}
      </h1>
      <p className="mt-4 max-w-[72ch] text-base leading-7 text-ink-soft sm:text-lg sm:leading-8">
        {turnsOn && `Not a word changes. The sale it announces may be advertised from ${formatApprovedDate(turnsOn)}, and not before. `}
        ClaimCheck checks each price, offer and hotel fact in a marketing email against the record that approves it, for the day it goes out. Drag the send date and see.
      </p>
    </>
  );
}

const steps = [
  {
    title: "Read the final text",
    text: "It pulls every price, fee, offer, date, perk, link and hotel fact out of the words as they will be sent. Whoever wrote the draft, a person or a model, gets no say in which claims it contains.",
  },
  {
    title: "Find the record behind each claim",
    text: "A record says who approved the fact, which hotels, regions and guests it covers, and on which days it may be published, booked and stayed on.",
  },
  {
    title: "Judge it for these dates",
    text: "One decision table gives each claim a verdict: pass, clarify or escalate. No model takes part in this step, so the same claims, records and dates always get the same answer.",
  },
  {
    title: "Hand the rest to a person",
    text: "Every open claim names its owner and offers wording made only of approved values. Nothing is ever sent by ClaimCheck.",
  },
];

export function HowDecided() {
  return (
    <section aria-labelledby="decides">
      <h2 id="decides" className="font-heading text-2xl text-ink">
        How a claim is decided
      </h2>
      <ol className="mt-6 grid gap-x-10 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="border-t-2 border-ink pt-3">
            <h3 className="font-heading text-[1.0625rem] leading-6 text-ink">
              <span className="mr-2 text-muted tabular-nums">{i + 1}</span>
              {s.title}
            </h3>
            <p className="mt-2 text-sm leading-6 text-ink-soft">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
