import { useCallback, useEffect, useState } from "react";
import type { Leaderboard, LeaderEntry, User } from "../../types/quiz";
import { getLeaderboard } from "../../api";
import { Avatar } from "../ui/Avatar";
import { EmptyState, ErrorState, Screen } from "../ui/Screen";
import { Icon } from "../ui/Icon";

const MEDALS = ["🥇", "🥈", "🥉"];

export function LeaderboardScreen({ user, onPlay }: { user: User | null; onPlay: () => void }) {
  const [data, setData] = useState<Leaderboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    getLeaderboard()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  // Refetch when the user's XP changes (e.g. after a quiz).
  useEffect(load, [load, user?.xp]);

  const meInTop = !!data?.me && data.top.some((e) => e.id === data.me!.id);

  return (
    <Screen
      title="Leaderboard"
      footer={
        data?.me && !meInTop ? <Row entry={data.me} highlight label="You" /> : undefined
      }
    >
      <div className="px-4 pb-6">
        <p className="-mt-1 mb-4 px-1 text-[15px] text-muted">Top players by total XP</p>
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !data ? (
          <div role="status" aria-label="Loading leaderboard" className="space-y-2">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton h-16 rounded-2xl" />
            ))}
          </div>
        ) : data.top.length === 0 ? (
          <EmptyState
            emoji="🏆"
            title="No champions yet"
            body="Finish a quiz to earn XP and claim the #1 spot."
            action={
              <button type="button" onClick={onPlay} className="w-full rounded-2xl bg-accent py-3 font-bold text-on-accent">
                Play a quiz
              </button>
            }
          />
        ) : (
          <ol className="space-y-2">
            {data.top.map((e) => (
              <li key={e.id}>
                <Row entry={e} highlight={e.id === user?.id} label={e.id === user?.id ? "You" : undefined} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </Screen>
  );
}

function Row({ entry, highlight, label }: { entry: LeaderEntry; highlight?: boolean; label?: string }) {
  const medal = MEDALS[entry.rank - 1];
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl p-3 ${highlight ? "bg-accent-soft ring-2 ring-accent/40" : "bg-surface shadow-card"}`}
    >
      <span className="w-8 shrink-0 text-center font-display text-[18px] font-black tabular-nums text-muted">
        {medal ?? `#${entry.rank}`}
      </span>
      <Avatar name={entry.first_name} seed={entry.id} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {entry.first_name || "Player"}
          {label && <span className="ml-1.5 rounded-full bg-accent px-2 py-0.5 text-[12px] font-bold text-on-accent">{label}</span>}
        </p>
        {entry.username && <p className="truncate text-[14px] text-muted">@{entry.username}</p>}
      </div>
      <span className="inline-flex items-center gap-1 font-display font-extrabold tabular-nums">
        <Icon name="star" size={16} className="text-gold" />
        {entry.xp}
      </span>
    </div>
  );
}
