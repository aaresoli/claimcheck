"use client";

import { Button, ButtonLink } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto my-16 max-w-lg rounded-xl border border-line bg-paper px-5 py-8 sm:px-8" role="alert">
      <p className="font-label text-xs text-escalate">Something went wrong</p>
      <h1 className="font-display mt-2 text-3xl text-ink">This page hit an error</h1>
      <p className="mt-2 text-sm text-muted">
        Your saved review is kept in this browser. If demo state looks corrupted, use “Reset demo” on the Owner inbox page.
        {error.digest && <span className="mt-1 block font-mono text-xs">Ref: {error.digest}</span>}
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Overview
        </ButtonLink>
      </div>
    </div>
  );
}
