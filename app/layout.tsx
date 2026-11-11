import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteNav } from "@/components/site-nav";
import { llmConfigured } from "@/lib/llm/config";
import { currentPersona } from "@/lib/auth/session";
import { archivo, archivoExt } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ClaimCheck", template: "%s · ClaimCheck" },
  description: "Temporal authority checks for brand marketing emails — university prototype",
  // Dark Reader rewrites inline brand-chip colors before hydration, causing mismatch warnings; opt out.
  other: { "darkreader-lock": "" },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const persona = await currentPersona();
  return (
    <html lang="en" className={`${archivo.variable} ${archivoExt.className} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-paper focus:px-3 focus:py-2 focus:shadow-lg focus:ring-1 focus:ring-line-strong"
        >
          Skip to content
        </a>
        <div
          role="note"
          className="no-print border-b border-amber-200/80 bg-amber-50 px-4 py-1 text-center font-label text-xs text-amber-900"
        >
          Sample data for a university capstone — not Marriott data or systems.
        </div>
        <SiteNav mode={llmConfigured() ? "llm" : "mock"} persona={persona} />
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
          {children}
        </main>
        <footer className="no-print border-t border-line bg-canvas">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 font-label text-xs text-muted sm:px-6">
            <span>
              ClaimCheck — Temporal authority checks for brand marketing emails (university prototype). MSIS Capstone, Indiana
              University Kelley · Sponsor: Accenture.
            </span>
            <span>ClaimCheck never sends email. A human makes every send decision.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
