import type { QuizSummary, User } from "../../types/quiz";
import { categoryEmoji, plural } from "../../lib/format";
import { EagleIllustration } from "../ui/EagleIllustration";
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
              className="relative mb-4 block w-full overflow-hidden rounded-3xl p-5 text-left shadow-card active:scale-[0.99] transition-transform"
              style={{ background: "linear-gradient(135deg, var(--hero-from), var(--hero-to))" }}
            >
              <EagleIllustration className="pointer-events-none absolute -right-6 -bottom-4 h-40 w-44 opacity-95" />
              <span className="inline-flex items-center gap-1 rounded-full bg-surface/80 px-2.5 py-1 text-[12px] font-bold tracking-wide text-accent uppercase">
                🇰🇿 Featured
              </span>
              <h1 className="mt-3 max-w-[60%] font-display text-[26px] leading-[1.1] font-black">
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
