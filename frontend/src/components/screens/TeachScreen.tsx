import { useCallback, useEffect, useState } from "react";
import type { HostedGame, QuizSummary } from "../../types/quiz";
import { createLiveGame, getHostedGames } from "../../api";
import { haptic } from "../../telegram";
import { categoryEmoji, plural } from "../../lib/format";
import { EmptyState, ErrorState, Screen, SectionTitle } from "../ui/Screen";
import { Icon } from "../ui/Icon";

interface TeachScreenProps {
  quizzes: QuizSummary[] | null;
  onHosted: (code: string) => void;
  onResume: (code: string) => void;
  onStats: (quizId: number) => void;
  onToast: (message: string) => void;
}

/** Teacher dashboard: host live games, resume running ones, review results and stats. */
export function TeachScreen({ quizzes, onHosted, onResume, onStats, onToast }: TeachScreenProps) {
  const [games, setGames] = useState<HostedGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(() => {
    setError(null);
    getHostedGames()
      .then(setGames)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function host(quiz: QuizSummary) {
    setStarting(quiz.id);
    try {
      const game = await createLiveGame(quiz.id);
      haptic.notify("success");
      onHosted(game.code);
    } catch (e) {
      haptic.notify("error");
      onToast(e instanceof Error ? e.message : "Couldn't start the game");
    } finally {
      setStarting(null);
    }
  }

  const running = games?.filter((g) => g.status === "lobby" || g.status === "question" || g.status === "reveal") ?? [];
  const finished = games?.filter((g) => g.status === "finished") ?? [];
  const playable = quizzes?.filter((q) => q.question_count > 0) ?? [];

  return (
    <Screen title="Classroom">
      <div className="space-y-7 px-4 pb-6">
        <p className="-mt-1 px-1 text-[15px] text-muted">
          Host a live game: everyone answers at the same time and sees the results together.
        </p>

        {running.length > 0 && (
          <section>
            <SectionTitle>Running now</SectionTitle>
            <ul className="space-y-2.5">
              {running.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => onResume(g.code)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-accent-soft p-3.5 text-left ring-2 ring-accent/30 active:scale-[0.99]"
                  >
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-on-accent"><Icon name="zap" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{g.quiz_title}</span>
                      <span className="block text-[14px] text-muted">Code {g.code} · {g.status === "lobby" ? "waiting in lobby" : "in progress"}</span>
                    </span>
                    <span className="font-semibold text-accent">Resume</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <SectionTitle>Host a live game</SectionTitle>
          {!quizzes ? (
            <div className="skeleton h-[76px] rounded-2xl" />
          ) : playable.length === 0 ? (
            <EmptyState emoji="📝" title="No quizzes to host" body="Create a quiz first, then host it live." />
          ) : (
            <ul className="space-y-2.5">
              {playable.map((q) => (
                <li key={q.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3.5 shadow-card">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-xl" aria-hidden="true">
                    {categoryEmoji(q.category)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-semibold leading-snug">{q.title}</span>
                    <span className="block text-[14px] text-muted">{plural(q.question_count, "question")}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onStats(q.id)}
                    aria-label={`Statistics for ${q.title}`}
                    className="grid h-10 w-10 place-items-center rounded-full text-muted active:bg-surface-2"
                  >
                    <Icon name="chart" />
                  </button>
                  <button
                    type="button"
                    onClick={() => host(q)}
                    disabled={starting !== null}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-[15px] font-bold text-on-accent active:scale-95 disabled:opacity-60"
                  >
                    <Icon name="zap" size={16} /> {starting === q.id ? "Starting…" : "Host"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <SectionTitle>Past games</SectionTitle>
          {error ? (
            <ErrorState message={error} onRetry={load} />
          ) : !games ? (
            <div className="skeleton h-[76px] rounded-2xl" />
          ) : finished.length === 0 ? (
            <EmptyState emoji="🏫" title="No games yet" body="Results of your live games will show up here." />
          ) : (
            <ul className="space-y-2.5">
              {finished.map((g) => {
                const n = g.players.length;
                const avg = n && g.question_count
                  ? g.players.reduce((s, p) => s + p.correct, 0) / (n * g.question_count)
                  : null;
                const expanded = open === g.id;
                return (
                  <li key={g.id} className="rounded-2xl bg-surface shadow-card">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : g.id)}
                      className="flex w-full items-center gap-3 p-3.5 text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{g.quiz_title}</span>
                        <span className="block text-[14px] text-muted">
                          {formatDate(g.created_at)} · {plural(n, "player")}
                          {avg !== null && ` · ${Math.round(avg * 100)}% correct`}
                        </span>
                      </span>
                      <Icon name="chevron" className={`text-muted transition-transform ${expanded ? "rotate-90" : ""}`} />
                    </button>
                    {expanded && (
                      <ol className="border-t border-line px-3.5 py-2">
                        {g.players.length === 0 && <li className="py-2 text-[15px] text-muted">Nobody joined.</li>}
                        {g.players.map((p, i) => (
                          <li key={i} className="flex items-center gap-3 py-1.5 text-[15px]">
                            <span className="w-6 text-center font-display font-black text-muted tabular-nums">{i + 1}</span>
                            <span className="min-w-0 flex-1 truncate">{p.name}</span>
                            <span className="text-muted tabular-nums">{p.correct}/{g.question_count}</span>
                            <span className="w-16 text-right font-display font-extrabold tabular-nums">{p.points.toLocaleString()}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Screen>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) +
    ", " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
