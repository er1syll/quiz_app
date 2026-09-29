import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { QuizSummary, ReportedQuiz, User } from "../../types/quiz";
import { deleteQuiz, dismissReports, getReports, searchUsers, setUserRole } from "../../api";
import { confirmDialog, haptic } from "../../telegram";
import { plural } from "../../lib/format";
import { EmptyState, ErrorState, Screen, SectionTitle } from "../ui/Screen";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";

interface AdminScreenProps {
  quizzes: QuizSummary[] | null;
  onBack: () => void;
  onOpenQuiz: (quizId: number) => void;
  onDeleted: (quizId: number) => void;
  onToast: (message: string) => void;
}

/** Moderation: reported quizzes, who is a teacher, and deleting any quiz. */
export function AdminScreen({ quizzes, onBack, onOpenQuiz, onDeleted, onToast }: AdminScreenProps) {
  const [reports, setReports] = useState<ReportedQuiz[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    getReports()
      .then(setReports)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function remove(quiz: QuizSummary) {
    if (!(await confirmDialog(`Delete “${quiz.title}” for everyone? This can't be undone.`))) return;
    try {
      await deleteQuiz(quiz.id);
      haptic.notify("success");
      setReports((rs) => rs?.filter((r) => r.quiz.id !== quiz.id) ?? null);
      onDeleted(quiz.id);
      onToast("Quiz deleted");
    } catch (e) {
      haptic.notify("error");
      onToast(e instanceof Error ? e.message : "Couldn't delete the quiz");
    }
  }

  async function dismiss(quiz: QuizSummary) {
    try {
      await dismissReports(quiz.id);
      setReports((rs) => rs?.filter((r) => r.quiz.id !== quiz.id) ?? null);
      onToast("Reports dismissed");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "Couldn't dismiss the reports");
    }
  }

  return (
    <Screen title="Moderation" onBack={onBack}>
      <div className="space-y-7 px-4 pb-8">
        <section>
          <SectionTitle>Reported quizzes</SectionTitle>
          {error ? (
            <ErrorState message={error} onRetry={load} />
          ) : !reports ? (
            <div className="skeleton h-24 rounded-2xl" />
          ) : reports.length === 0 ? (
            <EmptyState emoji="✅" title="Nothing reported" body="Quizzes that players flag will show up here." />
          ) : (
            <ul className="space-y-2.5">
              {reports.map((r) => (
                <li key={r.quiz.id} className="rounded-2xl bg-surface p-4 shadow-card">
                  <button type="button" onClick={() => onOpenQuiz(r.quiz.id)} className="block w-full text-left">
                    <p className="font-semibold">{r.quiz.title}</p>
                    <p className="text-[14px] text-muted">
                      {plural(r.reports, "report")} · {r.reasons.join(", ")}
                      {r.quiz.creator_name && ` · by ${r.quiz.creator_name}`}
                    </p>
                  </button>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => remove(r.quiz)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-3.5 py-2 text-[15px] font-semibold text-danger active:scale-95"
                    >
                      <Icon name="trash" size={16} /> Delete quiz
                    </button>
                    <button
                      type="button"
                      onClick={() => dismiss(r.quiz)}
                      className="rounded-full bg-surface-2 px-3.5 py-2 text-[15px] font-semibold active:scale-95"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Teachers onToast={onToast} />

        <section>
          <SectionTitle>All quizzes</SectionTitle>
          {!quizzes ? (
            <div className="skeleton h-16 rounded-2xl" />
          ) : (
            <ul className="space-y-2">
              {quizzes.map((q) => (
                <li key={q.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3 shadow-card">
                  <button type="button" onClick={() => onOpenQuiz(q.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-semibold">{q.title}</span>
                    <span className="block truncate text-[14px] text-muted">
                      {plural(q.question_count, "question")} · {q.creator_name ? `by ${q.creator_name}` : "official"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(q)}
                    aria-label={`Delete ${q.title}`}
                    className="grid h-10 w-10 place-items-center rounded-full text-muted active:bg-danger-soft active:text-danger"
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Screen>
  );
}

function Teachers({ onToast }: { onToast: (message: string) => void }) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[] | null>(null);
  const [searched, setSearched] = useState("");

  const search = useCallback(async (q: string) => {
    try {
      setUsers(await searchUsers(q));
      setSearched(q);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "Search failed");
    }
  }, [onToast]);

  // Start by listing the current teachers.
  useEffect(() => {
    search("");
  }, [search]);

  async function toggle(u: User) {
    const role = u.role === "teacher" ? "student" : "teacher";
    try {
      const updated = await setUserRole(u.id, role);
      setUsers((us) => us?.map((x) => (x.id === u.id ? updated : x)) ?? null);
      haptic.notify("success");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "Couldn't update the user");
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    search(query.trim());
  }

  return (
    <section>
      <SectionTitle>Teachers</SectionTitle>
      <form onSubmit={submit} className="mb-3 flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a user by name or @username"
          enterKeyHint="search"
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[16px] placeholder:text-muted/70 focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
        <button type="submit" className="rounded-xl bg-accent px-4 font-semibold text-on-accent active:scale-95">
          Search
        </button>
      </form>
      {!users ? (
        <div className="skeleton h-16 rounded-2xl" />
      ) : users.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-[15px] text-muted">
          {searched ? `Nobody matches “${searched}”.` : "No teachers yet. Search for a user to make them one."}
        </p>
      ) : (
        <ul className="space-y-2">
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3 shadow-card">
              <Avatar name={u.first_name} seed={u.id} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{u.first_name || "Player"}</span>
                {u.username && <span className="block truncate text-[14px] text-muted">@{u.username}</span>}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={u.role === "teacher"}
                aria-label={`Teacher mode for ${u.first_name}`}
                onClick={() => toggle(u)}
                className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${u.role === "teacher" ? "bg-accent" : "bg-surface-2 ring-1 ring-line"}`}
              >
                <span className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${u.role === "teacher" ? "translate-x-6" : ""}`} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
