import { useState } from "react";

// Stable, pleasant background per person (hash of the id).
const TINTS = ["#0a7f96", "#c77d00", "#7a4fd1", "#1f8a4c", "#c2410c", "#2563eb"];

export function Avatar({
  name,
  seed,
  photoUrl,
  size = 44,
}: {
  name: string;
  seed: number;
  photoUrl?: string | null;
  size?: number;
}) {
  const [broken, setBroken] = useState(false);
  const initial = name.trim()[0]?.toUpperCase() ?? "?";

  if (photoUrl && !broken) {
    return (
      <img
        src={photoUrl}
        alt=""
        width={size}
        height={size}
        onError={() => setBroken(true)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full font-display font-extrabold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: TINTS[Math.abs(seed) % TINTS.length],
      }}
    >
      {initial}
    </div>
  );
}
