import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { BlindResult } from "@/components/overview/blind-result";
import { HomeDesk } from "@/components/overview/home-desk";
import { HowDecided, Opening } from "@/components/overview/story";
import { deskExamples, deskHotels, firstOpening, turningOpening } from "@/lib/desk/start";
import { loadHoldoutRFirstRun } from "@/lib/eval/load";
import { laterBlindSet } from "@/lib/model-card";
import modelCard from "@/data/model-card.json";

export const dynamic = "force-dynamic";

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
 * later, on a desk where the reader can move the day. The static build (site/) opens with the same words and desk.
 */
export default function OverviewPage() {
  const turning = turningOpening();
  const start = turning ?? firstOpening();
  const planned = start.input.campaign.sendDate;
  const blind = loadHoldoutRFirstRun()?.report.metrics;
  return (
    <div>
      <div className="page-band">
        <Opening planned={planned} turnsOn={turning?.turnsOn} />
      </div>

      <div className="pt-10">
        <HomeDesk start={{ example: start.example, input: start.input, result: start.result }} examples={deskExamples} hotels={deskHotels} />
      </div>

      <div className="mt-20 border-t border-line-strong pt-10">
        <HowDecided />
      </div>

      {blind && (
        <div className="mt-20 border-t border-line-strong pt-10">
          <BlindResult emails={blind.emails} caught={blind.caught} planted={blind.plantedTotal} flagged={blind.falsePositives} correct={blind.correctTotal} later={laterBlindSet(modelCard)} />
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
