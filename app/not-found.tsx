import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <p className="text-xs font-semibold tracking-wider text-accent uppercase">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-ink">Page not found</h1>
      <p className="mt-2 text-sm text-muted">That page doesn&apos;t exist in this demo.</p>
      <div className="mt-6 flex justify-center gap-2">
        <ButtonLink href="/">Overview</ButtonLink>
        <ButtonLink href="/review" variant="secondary">
          Start a review
        </ButtonLink>
      </div>
    </div>
  );
}
