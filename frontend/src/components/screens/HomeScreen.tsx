import { useState, type FormEvent } from "react";
import type { QuizSummary, User } from "../../types/quiz";
import { getLiveGame } from "../../api";
import { haptic } from "../../telegram";
import { categoryEmoji, plural } from "../../lib/format";
import { Icon } from "../ui/Icon";
import { Avatar } from "../ui/Avatar";
import { EmptyState, ErrorState, SectionTitle } from "../ui/Screen";

interface HomeScreenProps {
  user: User | null;
  photoUrl: string | null;
  authError: string | null;
  quizzes: QuizSummary[] | null;
  error: string | null;
  onRetry: () => void;
  onRetryAuth: () => void;
  onOpenQuiz: (quizId: number) => void;
  onCreate: () => void;
  onProfile: () => void;
  onJoinLive: (code: string) => void;
}

export function HomeScreen({
  user,
  photoUrl,
  authError,
  quizzes,
  error,
  onRetry,
  onRetryAuth,
  onOpenQuiz,
  onCreate,
  onProfile,
  onJoinLive,
}: HomeScreenProps) {
  const [featured, ...rest] = quizzes ?? [];

  return (
    <div className="h-full overflow-y-auto overscroll-contain animate-screen-in">
      <div className="px-4 pt-4 pb-6">
        {/* Greeting + XP */}
        <div className="mb-5 flex items-center gap-3">
          {user && <Avatar name={user.first_name} seed={user.id} photoUrl={photoUrl} size={44} />}
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-medium text-muted">Сәлем{user ? "," : "!"} 👋</p>
            <p className="truncate font-display text-[22px] leading-tight font-black">
              {user ? user.first_name || "friend" : "Ready to play?"}
            </p>
          </div>
          {user && (
            <button
              type="button"
              onClick={onProfile}
              className="inline-flex items-center gap-1.5 rounded-full bg-gold-soft px-3 py-1.5 font-display font-extrabold tabular-nums text-ink active:scale-95"
              aria-label={`${user.xp} XP — open profile`}
            >
              <Icon name="star" size={16} className="text-gold" />
              {user.xp}
            </button>
          )}
        </div>

        {authError && (
          <div className="mb-4 flex items-start gap-3 rounded-2xl bg-gold-soft p-3.5" role="status">
            <Icon name="alert" className="mt-0.5 text-gold" />
            <div className="min-w-0 flex-1 text-[14px]">
              <p className="font-semibold">You're playing as a guest</p>
              <p className="text-muted">XP won't be saved. {authError}</p>
            </div>
            <button type="button" onClick={onRetryAuth} className="shrink-0 text-[14px] font-bold text-accent">
              Retry
            </button>
          </div>
        )}

        <JoinLiveCard canJoin={!!user} onJoin={onJoinLive} />

        {error ? (
          <ErrorState message={error} onRetry={onRetry} />
        ) : !quizzes ? (
          <HomeSkeleton />
        ) : !featured ? (
          <EmptyState
            emoji="📝"
            title="No quizzes yet"
            body="Be the first to create one."
            action={
              <button type="button" onClick={onCreate} className="w-full rounded-2xl bg-accent py-3 font-bold text-on-accent">
                Create a quiz
              </button>
            }
          />
        ) : (
          <>
            {/* Featured quiz */}
            <button
              type="button"
              onClick={() => onOpenQuiz(featured.id)}
              className="mb-4 block w-full rounded-3xl p-5 text-left shadow-card active:scale-[0.99] transition-transform"
              style={{ background: "linear-gradient(135deg, var(--hero-from), var(--hero-to))" }}
            >
              <span className="inline-flex items-center gap-1 rounded-full bg-surface/80 px-2.5 py-1 text-[12px] font-bold tracking-wide text-accent uppercase">
                🇰🇿 Featured
              </span>
              <h1 className="mt-3 font-display text-[26px] leading-[1.1] font-black">
                {featured.title}
              </h1>
              <p className="mt-1.5 text-[14px] font-medium text-muted">
                {plural(featured.question_count, "question")}
                {featured.category && ` · ${featured.category}`}
              </p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-accent px-5 py-3 font-display text-[16px] font-extrabold text-on-accent">
                Play now <Icon name="arrow" size={18} />
              </span>
            </button>

            {/* Create CTA */}
            <button
              type="button"
              onClick={onCreate}
              className="mb-6 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left active:scale-[0.99] transition-transform"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent-soft text-accent">
                <Icon name="pencil" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Make your own quiz</span>
                <span className="block text-[14px] text-muted">Challenge your friends in Telegram</span>
              </span>
              <Icon name="chevron" className="text-muted" />
            </button>

            <SectionTitle>More quizzes</SectionTitle>
            {rest.length === 0 ? (
              <EmptyState emoji="🌱" title="Nothing here yet" body="Community quizzes will show up here. Yours could be the first!" />
            ) : (
              <ul className="space-y-2.5">
                {rest.map((q) => (
                  <li key={q.id}>
                    <QuizRow quiz={q} mine={q.creator_id === user?.id} onOpen={() => onOpenQuiz(q.id)} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function JoinLiveCard({ canJoin, onJoin }: { canJoin: boolean; onJoin: (code: string) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (clean.length < 4) return setError("Enter the code your teacher shows.");
    if (!canJoin) return setError("Sign in through Telegram to join live games.");
    setBusy(true);
    setError(null);
    try {
      const game = await getLiveGame(clean);
      if (game.status === "finished") throw new Error("That game has already finished.");
      haptic.notify("success");
      setCode("");
      onJoin(game.code);
    } catch (err) {
      haptic.notify("error");
      setError(err instanceof Error ? err.message : "Couldn't find that game");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={join} className="mb-4 rounded-2xl bg-surface p-3.5 shadow-card">
      <label htmlFor="live-code" className="mb-2 flex items-center gap-1.5 text-[15px] font-semibold">
        <Icon name="zap" size={16} className="text-accent" /> Join a live game
      </label>
      <div className="flex gap-2">
        <input
          id="live-code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase());
            setError(null);
          }}
          placeholder="Game code"
          maxLength={8}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={!!error}
          aria-describedby={error ? "live-code-error" : undefined}
          className={`min-w-0 flex-1 rounded-xl border bg-bg px-3.5 py-2.5 font-display text-[18px] font-extrabold tracking-[0.2em] uppercase placeholder:font-sans placeholder:text-[16px] placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-muted/70 focus:outline-none focus:ring-2 focus:ring-accent/40 ${error ? "border-danger" : "border-line"}`}
        />
        <button
          type="submit"
          disabled={busy || !code}
          className="rounded-xl bg-accent px-4 font-display font-extrabold text-on-accent active:scale-95 disabled:opacity-50"
        >
          {busy ? "…" : "Join"}
        </button>
      </div>
      {error && <p id="live-code-error" className="mt-2 text-[14px] font-medium text-danger">{error}</p>}
    </form>
  );
}

export function QuizRow({
  quiz,
  mine,
  onOpen,
}: {
  quiz: QuizSummary;
  mine: boolean;
  onOpen: () => void;
}) {
  const by = mine ? "by you" : quiz.creator_name ? `by ${quiz.creator_name}` : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-2xl bg-surface p-3.5 text-left shadow-card active:scale-[0.99] transition-transform"
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-surface-2 text-2xl" aria-hidden="true">
        {categoryEmoji(quiz.category)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{quiz.title}</span>
        <span className="block truncate text-[14px] text-muted">
          {plural(quiz.question_count, "question")}
          {by && ` · ${by}`}
        </span>
      </span>
      <Icon name="chevron" className="text-muted" />
    </button>
  );
}

function HomeSkeleton() {
  return (
    <div aria-label="Loading quizzes" role="status">
      <div className="skeleton mb-4 h-52 rounded-3xl" />
      <div className="skeleton mb-6 h-[76px] rounded-2xl" />
      <div className="skeleton mb-3 h-5 w-32" />
      <div className="skeleton mb-2.5 h-[76px] rounded-2xl" />
      <div className="skeleton h-[76px] rounded-2xl" />
    </div>
  );
}
