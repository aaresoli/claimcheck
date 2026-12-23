import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { BlindResult } from "@/components/overview/blind-result";
import { HomeDesk } from "@/components/overview/home-desk";
import { formatApprovedDate, weekdayName } from "@/lib/dates";
import { deskExamples, deskHotels, firstOpening, turningOpening } from "@/lib/desk/start";
import { loadHoldoutRFirstRun } from "@/lib/eval/load";

export const dynamic = "force-dynamic";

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

const places = [
  { href: "/review", title: "Review an email", text: "Write or paste one, check it, fix it, and submit it with a full audit record." },
  { href: "/rollout", title: "Roll it out", text: "The same words for every hotel: see where they hold and where they don’t." },
  { href: "/inbox", title: "Answer as an owner", text: "Approve a missing rate and watch the waiting email clear." },
  { href: "/approved", title: "Watch approved emails", text: "An email that was true when approved drifts when a record changes." },
  { href: "/sources", title: "Browse the registry", text: "Every record, its owner, its scope and its dates." },
  { href: "/how-it-works", title: "See how it’s built", text: "The pipeline, the decision table and what each part is trusted with." },
];

/**
 * The front page is the argument, made with the product: an email that is wrong on its planned day and right a few days
 * later, on a desk where the reader can move the day. Its headline is read off the check, so it is true or it changes.
 */
export default function OverviewPage() {
  const turning = turningOpening();
  const start = turning ?? firstOpening();
  const planned = start.input.campaign.sendDate;
  const blind = loadHoldoutRFirstRun()?.report.metrics;
  return (
    <div>
      <div className="page-band">
        <h1 className="max-w-4xl font-display text-[2rem] leading-[1.08] text-ink sm:text-[2.875rem]">
          {turning ? `This email is wrong on ${weekdayName(planned)} and right on ${weekdayName(turning.turnsOn)}.` : "An email can be true on one day and false on the next."}
        </h1>
        <p className="mt-4 max-w-[72ch] text-base leading-7 text-ink-soft sm:text-lg sm:leading-8">
          {turning && `Not a word changes. The sale it announces may be advertised from ${formatApprovedDate(turning.turnsOn)}, and not before. `}
          ClaimCheck checks each price, offer and hotel fact in a marketing email against the record that approves it, for the day it goes out. Drag the send date and see.
        </p>
      </div>

      <div className="pt-10">
        <HomeDesk start={{ example: start.example, input: start.input, result: start.result }} examples={deskExamples} hotels={deskHotels} />
      </div>

      <section aria-labelledby="decides" className="mt-20 border-t border-line-strong pt-10">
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

      {blind && (
        <div className="mt-20 border-t border-line-strong pt-10">
          <BlindResult emails={blind.emails} caught={blind.caught} planted={blind.plantedTotal} flagged={blind.falsePositives} correct={blind.correctTotal} />
          <p className="mt-3">
            <Link href="/evaluate" className="font-medium text-accent underline underline-offset-4">
              All test sets, first runs and failure types
            </Link>
          </p>
        </div>
      )}

      <section aria-labelledby="rest" className="mt-20 border-t border-line-strong pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="rest" className="font-heading text-2xl text-ink">
            The work around the check
          </h2>
          <ButtonLink href="/review">Start a review</ButtonLink>
        </div>
        <ul className="mt-6 grid border-t border-line sm:grid-cols-2 sm:gap-x-10 xl:grid-cols-3">
          {places.map((p) => (
            <li key={p.href} className="border-b border-line py-4">
              <Link href={p.href} className="font-heading text-[1.0625rem] text-accent underline-offset-4 hover:underline">
                {p.title}
              </Link>
              <p className="mt-1 text-sm leading-6 text-ink-soft">{p.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 max-w-[75ch] text-[0.8125rem] leading-6 text-muted">
          A prototype on sample data: {deskHotels.length} hotels, most in a made-up city, with promotional emails only. No hotel company’s data or systems are used.
        </p>
      </section>
    </div>
  );
}
