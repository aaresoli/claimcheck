# ClaimCheck

**Temporal authority checks for brand marketing emails — POC**

MSIS Capstone (Indiana University, Kelley) · Sponsor: Accenture · Target: Marriott International

> Sample data for a university capstone — not Marriott data or systems. ClaimCheck never sends email.

ClaimCheck checks every factual claim (price, fee, offer, loyalty perk, hotel fact) in a promotional email against an
authority registry of approved sources and asks three questions: *Is there an approved source? Does it apply to this
hotel and region? Is it valid on the send, booking and stay dates?* Each claim gets **PASS**, **CLARIFY** (ask the owner)
or **ESCALATE** (to a person), always with its source and owner.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000 — works offline, no API key needed
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build && npm start` | Production build + server |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript strict check |
| `npm run lint` | ESLint |
| `npm run eval` | Evaluation harness over the test corpus |

_More sections (demo script, architecture, limitations) are filled in as milestones land — see `PROGRESS.md`._
