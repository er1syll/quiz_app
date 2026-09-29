interface CircularProgressProps {
  score: number;
  total: number;
}

export function CircularProgress({ score, total }: CircularProgressProps) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const pct = total ? score / total : 0;
  const offset = circumference * (1 - pct);
  const color = pct >= 0.7 ? "var(--success)" : pct >= 0.4 ? "var(--gold)" : "var(--danger)";

  return (
    <div
      className="relative grid h-44 w-44 place-items-center"
      role="img"
      aria-label={`${score} of ${total} correct`}
    >
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
        <circle cx="80" cy="80" r={radius} fill="none" stroke="var(--surface-2)" strokeWidth="12" />
        <circle
          cx="80"
          cy="80"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 1s ease-out" }}
        />
      </svg>
      <div className="flex flex-col items-center">
        <span className="font-display text-5xl font-black tabular-nums">{Math.round(pct * 100)}%</span>
        <span className="mt-0.5 text-sm font-semibold text-muted tabular-nums">
          {score} / {total} correct
        </span>
      </div>
    </div>
  );
}
