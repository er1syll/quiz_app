import { useCallback, useEffect, useState } from "react";
import type { QuizStats } from "../../types/quiz";
import { getQuizStats } from "../../api";
import { OPTION_LABELS } from "../../lib/format";
import { EmptyState, ErrorState, Screen, SectionTitle } from "../ui/Screen";

/** Per-quiz statistics: overall results and how each question went. */
export function QuizStatsScreen({ quizId, onBack }: { quizId: number; onBack: () => void }) {
  const [stats, setStats] = useState<QuizStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    getQuizStats(quizId)
      .then(setStats)
      .catch((e: Error) => setError(e.message));
  }, [quizId]);
  useEffect(load, [load]);

  const answeredQs = stats?.questions.filter((q) => q.correct_rate !== null) ?? [];
  const hardest = answeredQs.length > 1
    ? answeredQs.reduce((a, b) => ((b.correct_rate ?? 1) < (a.correct_rate ?? 1) ? b : a))
    : null;

  return (
    <Screen title={stats?.quiz.title ?? "Statistics"} onBack={onBack}>
      <div className="px-4 pb-8">
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !stats ? (
          <div role="status" aria-label="Loading statistics">
            <div className="skeleton mb-6 h-24 rounded-2xl" />
            {[0, 1, 2].map((i) => <div key={i} className="skeleton mb-3 h-32 rounded-2xl" />)}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2.5">
              <Tile value={String(stats.attempts)} label={stats.attempts === 1 ? "play" : "plays"} />
              <Tile value={String(stats.players)} label={stats.players === 1 ? "player" : "players"} />
              <Tile value={stats.avg_pct === null ? "—" : `${Math.round(stats.avg_pct * 100)}%`} label="avg score" />
            </div>

            {hardest && hardest.correct_rate !== null && (
              <div className="mt-4 rounded-2xl bg-gold-soft p-4 text-[15px]">
                <p className="font-semibold">Hardest question</p>
                <p className="mt-0.5 text-muted">
                  “{hardest.text}”: only {Math.round(hardest.correct_rate * 100)}% got it right.
                </p>
              </div>
            )}

            <div className="mt-7">
              <SectionTitle>Question by question</SectionTitle>
              {answeredQs.length === 0 ? (
                <EmptyState emoji="📊" title="No answers yet" body="Stats appear once people play this quiz." />
              ) : (
                <ol className="space-y-3">
                  {stats.questions.map((q, i) => {
                    const pct = q.correct_rate === null ? null : Math.round(q.correct_rate * 100);
                    const tone = pct === null ? "bg-surface-2" : pct >= 70 ? "bg-success" : pct >= 40 ? "bg-gold" : "bg-danger";
                    return (
                      <li key={q.id} className="rounded-2xl bg-surface p-4 shadow-card">
                        <div className="flex items-start gap-3">
                          <p className="min-w-0 flex-1 font-semibold leading-snug">{i + 1}. {q.text}</p>
                          <span className="font-display text-[20px] font-black tabular-nums">{pct === null ? "—" : `${pct}%`}</span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                          <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct ?? 0}%` }} />
                        </div>
                        <p className="mt-1 text-[13px] text-muted">
                          {q.answered} {q.answered === 1 ? "answer" : "answers"}
                          {timeouts(q) > 0 && ` · ${timeouts(q)} ran out of time`}
                        </p>
                        {q.answered > 0 && (
                          <ul className="mt-3 space-y-1.5">
                            {q.options.map((o, j) => (
                              <li key={j} className="flex items-center gap-2 text-[14px]">
                                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold ${o.correct ? "bg-success text-white" : "bg-surface-2 text-muted"}`}>
                                  {OPTION_LABELS[j]}
                                </span>
                                <span className={`min-w-0 flex-1 truncate ${o.correct ? "font-semibold" : ""}`}>{o.text}</span>
                                <span className="w-16 shrink-0">
                                  <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2">
                                    <span
                                      className={`block h-full rounded-full ${o.correct ? "bg-success" : "bg-muted/50"}`}
                                      style={{ width: `${(o.count / q.answered) * 100}%` }}
                                    />
                                  </span>
                                </span>
                                <span className="w-6 text-right tabular-nums text-muted">{o.count}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </>
        )}
      </div>
    </Screen>
  );
}

/** "Answered" includes players who didn't pick anything before the timer ran out. */
function timeouts(q: QuizStats["questions"][number]): number {
  return q.answered - q.options.reduce((sum, o) => sum + o.count, 0);
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl bg-surface py-3.5 shadow-card">
      <span className="font-display text-[24px] leading-none font-black tabular-nums">{value}</span>
      <span className="mt-1.5 text-[13px] text-muted">{label}</span>
    </div>
  );
}
