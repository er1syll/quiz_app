import { useCallback, useEffect, useState } from "react";
import type { User, QuizSummary, MyStats, Role } from "../../types/quiz";
import { deleteQuiz, getMyQuizzes, getMyStats } from "../../api";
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
  onRoleChange: (role: Role) => Promise<void>;
  onModeration: () => void;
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
  onRoleChange,
  onModeration,
}: ProfileScreenProps & { user: User }) {
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<MyStats | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  const lvl = levelFor(user.xp);
  const teacher = user.role === "teacher";

  // Refresh when XP changes (a quiz or live game just finished).
  useEffect(() => {
    getMyStats().then(setStats).catch(() => setStats(null));
  }, [user.xp]);

  async function toggleTeacher() {
    setSavingRole(true);
    try {
      await onRoleChange(teacher ? "student" : "teacher");
      haptic.notify("success");
    } catch {
      haptic.notify("error");
    } finally {
      setSavingRole(false);
    }
  }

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

        <div className="mt-3 grid grid-cols-4 gap-2">
          <StatTile value={stats ? String(stats.played) : "–"} label="played" />
          <StatTile
            value={stats?.accuracy != null ? `${Math.round(stats.accuracy * 100)}%` : "–"}
            label="accuracy"
          />
          <StatTile value={stats ? `#${stats.rank}` : "–"} label="rank" />
          <StatTile value={stats ? String(stats.live_played) : "–"} label="live games" />
        </div>

        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-card">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <Icon name="users" />
          </span>
          <div className="min-w-0 flex-1">
            <p id="teacher-label" className="font-semibold">Teacher mode</p>
            <p className="text-[14px] text-muted">
              {teacher || user.can_enable_teacher
                ? "Host live games for your class and see quiz statistics."
                : "Ask an admin to turn this on for you, to host live games for your class."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={teacher}
            aria-labelledby="teacher-label"
            disabled={savingRole || (!teacher && !user.can_enable_teacher)}
            onClick={toggleTeacher}
            className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-60 ${teacher ? "bg-accent" : "bg-surface-2 ring-1 ring-line"}`}
          >
            <span
              className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${teacher ? "translate-x-6" : ""}`}
            />
          </button>
        </div>

        {user.is_admin && (
          <button
            type="button"
            onClick={onModeration}
            className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-surface p-4 text-left shadow-card active:scale-[0.99]"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold-soft text-ink">
              <Icon name="flag" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Moderation</span>
              <span className="block text-[14px] text-muted">Reported quizzes, teachers, delete any quiz</span>
            </span>
            <Icon name="chevron" className="text-muted" />
          </button>
        )}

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

function StatTile({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl bg-surface px-1 py-3 text-center shadow-card">
      <span className="font-display text-[19px] leading-none font-black tabular-nums">{value}</span>
      <span className="mt-1 text-[12px] leading-tight text-muted">{label}</span>
    </div>
  );
}
