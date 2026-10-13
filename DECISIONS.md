# Decisions log

One line per decision: what was decided and why. Newest at the bottom of each section.

## Setup / tooling
- **Pinned dependency versions ≥ 2 weeks old** (Next 16.3.6, React 19.2.8, Tailwind 4.3.3, Zod 4.6.5, Vitest 5.0.2, TypeScript 5.9.3, ESLint 9) — reproducible installs; avoid day-old releases. TypeScript 5.9 chosen over 7.x for tooling compatibility.
- **`npm audit` reports advisories on next 16.3.6 (cache poisoning / image-optimizer SSRF in self-hosted SSG/ISR)** — fix is in 16.4.0, released the day before this run. Accepted for a localhost-only demo with no ISR or remote images; upgrade before any hosted deployment.
- **No Google Fonts (system font stack)** — `next/font/google` downloads at build time, which breaks the "works fully offline" requirement.
- **Config copied from `create-next-app@16.3.6`** rather than running it in place (the folder was not empty).
