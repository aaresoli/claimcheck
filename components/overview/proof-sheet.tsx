import { VerdictChip } from "@/components/verdict";
import type { SampleProof } from "./sample-proof";

const mark = {
  PASS: { underline: "decoration-pass", number: "text-pass", reason: "text-pass" },
  CLARIFY: { underline: "decoration-clarify", number: "text-clarify", reason: "text-clarify" },
  ESCALATE: { underline: "decoration-escalate", number: "text-escalate", reason: "text-escalate" },
};

/**
 * A checked email laid out as a marked-up proof: the email on a sheet of paper (serif, the marketer's words) with each
 * checked claim underlined in its verdict color and numbered, and the checker's notes in the margin beside it (sans).
 */
export function ProofSheet({ proof }: { proof: SampleProof }) {
  const totalClaims = Object.values(proof.counts).reduce((sum, count) => sum + count, 0);

  return (
    <figure className="min-w-0">
      <div className="grid min-w-0 items-start gap-x-12 gap-y-8 lg:grid-cols-12">
        <div className="sheet min-w-0 lg:col-span-7">
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line px-6 py-3 font-label text-xs text-muted sm:px-9">
            <span>Checked email, {proof.propertyName}</span>
            <span>Send {proof.sendDate}</span>
          </div>
          <div className="min-w-0 px-6 pt-6 pb-8 sm:px-9 sm:pt-7 sm:pb-10">
            <p className="sr-only">Subject</p>
            <p className="font-serif text-[1.5rem] leading-tight font-medium text-ink sm:text-[1.75rem]">{proof.subject}</p>
            <div className="mt-5 space-y-4 font-serif text-[1.0625rem] leading-[1.75] text-ink">
              {proof.paragraphs.map((paragraph, i) => (
                <p key={i} className="whitespace-pre-line">
                  {paragraph.map((run, j) =>
                    run.note ? (
                      <span key={j} className={`underline decoration-2 underline-offset-[5px] ${mark[run.note.verdict].underline}`}>
                        {run.text}
                        <sup className={`ml-0.5 font-sans text-[0.6875rem] font-semibold ${mark[run.note.verdict].number}`}>{run.note.n}</sup>
                      </span>
                    ) : (
                      <span key={j}>{run.text}</span>
                    ),
                  )}
                </p>
              ))}
            </div>
          </div>
        </div>
        <ol className="min-w-0 divide-y divide-line lg:col-span-5 lg:pt-2">
          {proof.notes.map((note) => (
            <li key={note.n} className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] py-5 first:pt-0 last:pb-0">
              <span className={`font-heading text-lg leading-6 tabular-nums ${mark[note.verdict].number}`}>
                <span className="sr-only">Note </span>
                {note.n}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <VerdictChip verdict={note.verdict} size="sm" className="text-xs!" />
                  <span className="font-label text-xs text-muted">{note.typeLabel}</span>
                </div>
                <p className="mt-2.5 font-serif text-[1.1875rem] leading-6 text-ink italic">“{note.claimText}”</p>
                {note.reason && <p className={`mt-1.5 text-sm leading-5 ${mark[note.verdict].reason}`}>{note.reason}</p>}
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs leading-5">
                  <div className="col-span-2 grid grid-cols-subgrid">
                    <dt className="font-label text-xs text-muted">Source</dt>
                    <dd className="min-w-0 text-xs text-ink-soft">{note.sourceTitle ?? "No source found"}</dd>
                  </div>
                  <div className="col-span-2 grid grid-cols-subgrid">
                    <dt className="font-label text-xs text-muted">Owner</dt>
                    <dd className="min-w-0 text-xs text-ink-soft">{note.ownerRole}</dd>
                  </div>
                  {note.windows.map((window) => (
                    <div key={window.label} className="col-span-2 grid grid-cols-subgrid">
                      <dt className="font-label text-xs text-muted">{window.label}</dt>
                      <dd className="min-w-0 text-xs whitespace-nowrap text-ink-soft">{window.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <figcaption className="mt-4 font-label text-xs text-muted">
        A check of this sample email against the sample registry. {proof.notes.length} of its {totalClaims} claims are shown.
      </figcaption>
    </figure>
  );
}
