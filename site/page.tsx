import { BlindResult, type BlindCounts } from "@/components/overview/blind-result";
import { HowDecided, Opening } from "@/components/overview/story";
import { TimeDesk, type DeskExample, type DeskHotel, type DeskStart } from "@/components/desk/time-desk";

export interface SiteData {
  start: DeskStart;
  turnsOn?: string;
  examples: DeskExample[];
  hotels: DeskHotel[];
  blind: BlindCounts;
  /** Where the source is, when the build is told. */
  repo?: string;
}

/** The time desk as one static page: the app's own components and engine, with no server behind them. */
export function SitePage({ start, turnsOn, examples, hotels, blind, repo }: SiteData) {
  return (
    <div className="flex min-h-screen flex-col antialiased">
      <p role="note" className="bg-ink-deep px-4 py-1.5 text-center font-label text-xs text-on-ink-soft">
        Sample data for a university capstone — not Marriott data or systems.
      </p>
      <header className="on-ink bg-ink">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="flex items-center gap-2">
            <span aria-hidden className="flex size-[22px] items-center justify-center rounded-[3px] text-[13px] leading-none font-bold text-accent-bright ring-[1.5px] ring-accent-bright ring-inset">
              ✓
            </span>
            <span className="font-display text-xl text-white">
              Claim<span className="text-accent-bright">Check</span>
            </span>
          </span>
          {repo && (
            <a href={repo} className="py-2 text-sm text-on-ink-soft underline-offset-4 hover:text-white hover:underline">
              Source and full app
            </a>
          )}
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="page-band">
          <Opening planned={start.input.campaign.sendDate} turnsOn={turnsOn} />
        </div>
        <div className="pt-10">
          <TimeDesk start={start} examples={examples} hotels={hotels} />
        </div>
        <div className="mt-20 border-t border-line-strong pt-10">
          <HowDecided />
        </div>
        <div className="mt-20 border-t border-line-strong pt-10">
          <BlindResult {...blind} />
        </div>
      </main>
      <footer className="mt-8 bg-ink text-on-ink-soft">
        <div className="mx-auto max-w-7xl px-4 py-7 text-[0.8125rem] leading-6 sm:px-6">
          <p className="max-w-[75ch]">
            ClaimCheck is a university prototype: an MSIS capstone at Indiana University’s Kelley School of Business, sponsored by Accenture. The hotels, records and emails here are made-up samples. What
            you type stays in this tab.
          </p>
        </div>
      </footer>
    </div>
  );
}
