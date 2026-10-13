"use client";

import { Button, ButtonLink } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg py-16 text-center" role="alert">
      <p className="text-xs font-semibold tracking-wider text-escalate uppercase">Something went wrong</p>
      <h1 className="mt-2 text-2xl font-semibold text-ink">This page hit an error</h1>
      <p className="mt-2 text-sm text-muted">
        Your saved review is kept in this browser. If demo state looks corrupted, use “Reset demo” on the Owner inbox page.
        {error.digest && <span className="mt-1 block font-mono text-xs">Ref: {error.digest}</span>}
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Overview
        </ButtonLink>
      </div>
    </div>
  );
}
