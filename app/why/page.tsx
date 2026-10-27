import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Why this matters" };

const CASES = [
  {
    tag: "Chatbot accountability",
    title: "Air Canada (2024)",
    body: "In Moffatt v. Air Canada, a Canadian tribunal (BC Civil Resolution Tribunal) held the airline responsible after its website chatbot gave a customer wrong information about bereavement fares and refunds. The airline could not disclaim what its own chatbot said.",
    lesson: "Companies are accountable for what their automated channels tell customers.",
  },
  {
    tag: "Advertised prices",
    title: "UK ASA “from” price rulings",
    body: "The UK Advertising Standards Authority ruled against “from” price ads by Hilton, Accor and Travelodge because the advertised starting prices applied to too few rooms or dates to be a fair headline price.",
    lesson: "A “from” price must be real and available for the dates promoted.",
  },
  {
    tag: "Hotel fees",
    title: "Marriott — Pennsylvania settlement (2023)",
    body: "Marriott agreed to a $225,000 settlement with Pennsylvania over not showing resort fees up front in advertised room prices.",
    lesson: "Mandatory fees belong in the price shown, not in the fine print.",
  },
  {
    tag: "Regulation",
    title: "US FTC Rule on Unfair or Deceptive Fees (effective May 2025)",
    body: "For short-term lodging, an ad that shows a price must show the total price, including mandatory fees such as resort or destination fees.",
    lesson: "Every price in a hotel promo needs the right total for that property.",
  },
];

export default function WhyPage() {
  return (
    <>
      <PageHeader
        eyebrow="Why this matters"
        title="Companies answer for what their ads and chatbots say — even when AI wrote it"
        description="Public cases summarized for context. ClaimCheck does not provide legal advice; it routes legal questions to Legal & Compliance."
      />
      <div className="grid gap-4 md:grid-cols-2">
        {CASES.map((c) => (
          <article key={c.title} className="flex flex-col rounded-xl border border-line bg-paper p-5">
            <p className="text-[11px] font-semibold tracking-wider text-accent uppercase">{c.tag}</p>
            <h2 className="mt-1 text-lg font-semibold text-ink">{c.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-6 text-ink-soft">{c.body}</p>
            <p className="mt-3 border-t border-line pt-3 text-sm font-medium text-ink">{c.lesson}</p>
          </article>
        ))}
      </div>

      <section className="mt-10 grid gap-6 rounded-2xl border border-line bg-paper p-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <h2 className="text-lg font-semibold text-ink">The risk if claims go unchecked</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            At a multi-brand company where most hotels are franchised, promo emails are often written by property staff — increasingly with AI help — and approved centrally.
          </p>
          <p className="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm leading-6 text-ink-soft ring-1 ring-line">
            Marriott&apos;s rooms are roughly <strong className="text-ink">66% franchised</strong> and <strong className="text-ink">32% managed</strong> (Marriott 2025 Form 10-K, approximate). At a
            franchised hotel, the owner&apos;s staff run the property and often write its local marketing.
          </p>
        </div>
        <ul className="space-y-3 text-sm leading-6 text-ink-soft lg:col-span-2">
          <li>
            <strong className="text-ink">Stale facts:</strong> last month&apos;s rate, a retired offer, or a promotion whose stay dates don&apos;t cover the campaign.
          </li>
          <li>
            <strong className="text-ink">Wrong scope:</strong> a perk or package that exists at a sister property, another brand, or another region — not this hotel.
          </li>
          <li>
            <strong className="text-ink">Missing totals and risky language:</strong> prices without mandatory fees; guarantees and superlatives that need substantiation or legal review.
          </li>
          <li>
            <strong className="text-ink">No paper trail:</strong> when a customer or regulator asks “who approved this?”, nobody can show the source, owner and dates.
          </li>
        </ul>
      </section>
      <div className="mt-8">
        <ButtonLink href="/review">See it catch these in a review</ButtonLink>
      </div>
    </>
  );
}
