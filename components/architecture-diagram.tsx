const steps = [
  ["Marketer", "sets campaign"],
  ["Drafter", "LLM optional"],
  ["Registry", "via connector"],
  ["Draft", "final text"],
  ["Extractor", "claims"],
  ["Verifier", "deterministic"],
  ["Human gate", "approval"],
  ["Email platform", "not built"],
] as const;

export function ArchitectureDiagram() {
  return (
    <div className="overflow-x-auto rounded-lg bg-canvas px-3 py-2" tabIndex={0} role="region" aria-label="Architecture diagram">
      <svg
        role="img"
        aria-labelledby="e18-architecture-title e18-architecture-desc"
        viewBox="0 0 1210 160"
        className="min-w-[960px] w-full"
      >
        <title id="e18-architecture-title">ClaimCheck architecture and proposed email platform handoff</title>
        <desc id="e18-architecture-desc">
          Marketer to optional LLM drafter, proposed registry connector, final draft, claim extractor,
          deterministic verifier, human approval gate, then a dashed proposed email platform handoff.
          The email platform integration is not built and ClaimCheck never sends email.
        </desc>
        <defs>
          <marker id="e18-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <path d="M0 0 L7 3.5 L0 7" fill="none" stroke="var(--color-ink-soft)" strokeWidth="1.3" />
          </marker>
        </defs>
        {steps.map(([name, subtitle], i) => {
          const x = 5 + i * 151;
          return (
            <g key={name}>
              <rect
                x={x}
                y="35"
                width="135"
                height="74"
                rx="3"
                fill="var(--color-paper)"
                stroke={i === 7 ? "var(--color-muted)" : "var(--color-line-strong)"}
                strokeWidth="1"
                strokeDasharray={i === 7 ? "5 4" : undefined}
              />
              <text x={x + 67.5} y="65" textAnchor="middle" fontSize="14" fontWeight="600" fill="var(--color-ink)">{name}</text>
              <text x={x + 67.5} y="88" textAnchor="middle" fontSize="11" fill="var(--color-ink-soft)">{subtitle}</text>
              {i < steps.length - 1 && (
                <line
                  x1={x + 137}
                  y1="72"
                  x2={x + 148}
                  y2="72"
                  stroke="var(--color-ink-soft)"
                  strokeWidth="1"
                  strokeDasharray={i === 6 ? "4 3" : undefined}
                  markerEnd="url(#e18-arrow)"
                />
              )}
            </g>
          );
        })}
        <text x="1105" y="137" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--color-ink-soft)">
          Proposed only · never sends
        </text>
      </svg>
    </div>
  );
}
