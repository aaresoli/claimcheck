import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl border-t border-line py-16">
      <p className="font-label text-xs text-accent">404</p>
      <h1 className="font-display mt-2 text-2xl text-ink">Page not found</h1>
      <p className="mt-2 text-sm text-muted">That page doesn&apos;t exist in this demo.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <ButtonLink href="/">Overview</ButtonLink>
        <ButtonLink href="/review" variant="secondary">
          Start a review
        </ButtonLink>
      </div>
    </div>
  );
}
