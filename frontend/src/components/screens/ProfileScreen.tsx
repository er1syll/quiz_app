import { useCallback, useEffect, useState } from "react";
import type { User, QuizSummary } from "../../types/quiz";
import { deleteQuiz, getMyQuizzes } from "../../api";
import { confirmDialog, haptic } from "../../telegram";
import { levelFor } from "../../lib/format";
import { Avatar } from "../ui/Avatar";
import { EmptyState, ErrorState, Screen, SectionTitle } from "../ui/Screen";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { QuizRow } from "./HomeScreen";

interface ProfileScreenProps {
  user: User | null;
  photoUrl: string | null;
  authError: string | null;
  onRetryAuth: () => void;
  onCreate: () => void;
  onOpenQuiz: (quizId: number) => void;
  onDeleted: (quizId: number) => void;
}

export function ProfileScreen(props: ProfileScreenProps) {
  const { user, authError, onRetryAuth } = props;
  if (!user) {
    return (
      <Screen title="Profile">
        <div className="px-4">
          <ErrorState
            message={authError ?? "Open the app from Telegram to get a profile and keep your XP."}
            onRetry={onRetryAuth}
          />
        </div>
      </Screen>
    );
  }
  return <SignedInProfile {...props} user={user} />;
}

function SignedInProfile({
  user,
  photoUrl,
  onCreate,
  onOpenQuiz,
  onDeleted,
}: ProfileScreenProps & { user: User }) {
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lvl = levelFor(user.xp);

  const load = useCallback(() => {
    setError(null);
    getMyQuizzes()
      .then(setQuizzes)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function remove(q: QuizSummary) {
    if (!(await confirmDialog(`Delete “${q.title}”? This can't be undone.`))) return;
    try {
      await deleteQuiz(q.id);
      haptic.notify("success");
      setQuizzes((qs) => qs?.filter((x) => x.id !== q.id) ?? null);
      onDeleted(q.id);
    } catch (e) {
      haptic.notify("error");
      setError(e instanceof Error ? e.message : "Failed to delete quiz");
    }
  }

  return (
    <Screen title="Profile">
      <div className="px-4 pb-6">
        <div className="rounded-3xl bg-surface p-5 shadow-card">
          <div className="flex items-center gap-4">
            <Avatar name={user.first_name} seed={user.id} photoUrl={photoUrl} size={64} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-[22px] leading-tight font-black">{user.first_name || "Player"}</p>
              {user.username && <p className="truncate text-[15px] text-muted">@{user.username}</p>}
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="font-display text-[17px] font-extrabold">Level {lvl.level}</span>
              <span className="inline-flex items-center gap-1 font-display font-extrabold tabular-nums">
                <Icon name="star" size={16} className="text-gold" /> {user.xp} XP
              </span>
            </div>
            <div
              className="h-3 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={lvl.needed}
              aria-valuenow={lvl.into}
              aria-label={`Progress to level ${lvl.level + 1}`}
            >
              <div className="h-full rounded-full bg-gold transition-[width] duration-500" style={{ width: `${lvl.pct * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[14px] text-muted">
              {lvl.needed - lvl.into} XP to level {lvl.level + 1}
            </p>
          </div>
        </div>

        <div className="mt-7">
          <SectionTitle
            action={
              <button type="button" onClick={onCreate} className="inline-flex items-center gap-1 font-semibold text-accent">
                <Icon name="plus" size={18} /> New
              </button>
            }
          >
            My quizzes
          </SectionTitle>

          {error ? (
            <ErrorState message={error} onRetry={load} />
          ) : !quizzes ? (
            <div role="status" aria-label="Loading your quizzes" className="space-y-2.5">
              <div className="skeleton h-[76px] rounded-2xl" />
              <div className="skeleton h-[76px] rounded-2xl" />
            </div>
          ) : quizzes.length === 0 ? (
            <EmptyState
              emoji="✏️"
              title="No quizzes yet"
              body="Create a quiz and share it with friends in Telegram."
              action={<Button onClick={onCreate}>Create a quiz</Button>}
            />
          ) : (
            <ul className="space-y-2.5">
              {quizzes.map((q) => (
                <li key={q.id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <QuizRow quiz={q} mine onOpen={() => onOpenQuiz(q.id)} />
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(q)}
                    aria-label={`Delete ${q.title}`}
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-muted active:bg-danger-soft active:text-danger"
                  >
                    <Icon name="trash" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Screen>
  );
}
