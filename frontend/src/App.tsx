import { useCallback, useEffect, useRef, useState } from "react";
import type { Answers, PlayResult, Question, QuizSummary, Role, User, XpAward } from "./types/quiz";
import { authenticate, getMe, listQuizzes, reportQuiz, submitAttempt, updateRole } from "./api";
import {
  botLink,
  confirmDialog,
  getLaunchLiveCode,
  getLaunchQuizId,
  getTelegramUser,
  initTelegram,
  isTelegram,
  liveGameLink,
  share,
} from "./telegram";
import { TabBar, type Tab } from "./components/ui/TabBar";
import { Toast } from "./components/ui/Toast";
import { Screen } from "./components/ui/Screen";
import { HomeScreen } from "./components/screens/HomeScreen";
import { QuizIntroScreen } from "./components/screens/QuizIntroScreen";
import { PlayScreen } from "./components/screens/PlayScreen";
import { ResultsScreen } from "./components/screens/ResultsScreen";
import { LeaderboardScreen } from "./components/screens/LeaderboardScreen";
import { ProfileScreen } from "./components/screens/ProfileScreen";
import { CreateQuizScreen } from "./components/screens/CreateQuizScreen";
import { LiveGameScreen } from "./components/screens/LiveGameScreen";
import { TeachScreen } from "./components/screens/TeachScreen";
import { QuizStatsScreen } from "./components/screens/QuizStatsScreen";
import { AdminScreen } from "./components/screens/AdminScreen";

// Navigation is a stack on top of a root tab. Screens pushed on the stack
// cover the tab (which stays mounted, so its scroll position survives).
type Route =
  | { name: "intro"; quizId: number }
  | { name: "play"; quizId: number; run: number }
  | { name: "results"; result: PlayResult }
  | { name: "create" }
  | { name: "live"; code: string }
  | { name: "stats"; quizId: number }
  | { name: "admin" };

initTelegram();
const launchQuizId = getLaunchQuizId();
const launchLiveCode = getLaunchLiveCode();
const photoUrl = getTelegramUser()?.photo_url ?? null;

export default function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [stack, setStack] = useState<Route[]>([]);
  const top = stack[stack.length - 1];

  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [award, setAward] = useState<XpAward>({ status: "pending" });
  const [toast, setToast] = useState<string | null>(null);
  const [teachKey, setTeachKey] = useState(0); // bump to refetch Classroom data
  const runRef = useRef(0);

  const push = (r: Route) => setStack((s) => [...s, r]);
  const pop = () => setStack((s) => s.slice(0, -1));
  const replaceTop = (r: Route) => setStack((s) => [...s.slice(0, -1), r]);
  const goTab = (t: Tab) => {
    setStack([]);
    setTab(t);
  };
  const clearToast = useCallback(() => setToast(null), []);

  const signIn = useCallback(async () => {
    try {
      setUser(await authenticate());
      setAuthError(null);
    } catch (e) {
      setUser(null);
      setAuthError(
        isTelegram()
          ? e instanceof Error ? e.message : "Login failed."
          : "Open the app from Telegram to sign in.",
      );
    } finally {
      setAuthChecked(true);
    }
  }, []);

  // XP/role can change server-side (e.g. after a live game).
  const refreshUser = useCallback(() => {
    getMe().then(setUser).catch(() => {});
  }, []);

  const loadQuizzes = useCallback(async () => {
    setQuizError(null);
    try {
      setQuizzes(await listQuizzes());
    } catch (e) {
      setQuizError(e instanceof Error ? e.message : "Failed to load quizzes");
    }
  }, []);

  useEffect(() => {
    signIn();
    loadQuizzes();
  }, [signIn, loadQuizzes]);

  // Opened from a shared link (bot /start quiz_<id>): jump to that quiz once.
  const launched = useRef(false);
  useEffect(() => {
    if (launched.current || !quizzes || launchQuizId === null) return;
    launched.current = true;
    if (quizzes.some((q) => q.id === launchQuizId)) push({ name: "intro", quizId: launchQuizId });
    else setToast("That quiz is no longer available");
  }, [quizzes]);

  // Opened from a live game invite (bot /start live_<code>): join once signed in.
  const launchedLive = useRef(false);
  useEffect(() => {
    if (launchedLive.current || !authChecked || launchLiveCode === null) return;
    launchedLive.current = true;
    if (user) push({ name: "live", code: launchLiveCode });
    else setToast("Sign in through Telegram to join live games");
  }, [authChecked, user]);

  // Leaving Teacher mode while on the Classroom tab.
  useEffect(() => {
    if (tab === "teach" && user?.role !== "teacher") setTab("profile");
  }, [tab, user?.role]);

  async function changeRole(role: Role) {
    try {
      setUser(await updateRole(role));
      setToast(role === "teacher" ? "Teacher mode on: see the Classroom tab" : "Teacher mode off");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't update your profile");
      throw e;
    }
  }

  const findQuiz = (id: number) => quizzes?.find((q) => q.id === id);

  function startQuiz(quizId: number) {
    const route: Route = { name: "play", quizId, run: ++runRef.current };
    if (top?.name === "results") replaceTop(route);
    else push(route);
  }

  function finishQuiz(quiz: QuizSummary, questions: Question[], answers: Answers) {
    const score = answers.filter((a, i) => a === questions[i].correct).length;
    const run = runRef.current;
    // Replace play with results, so Back goes to the quiz intro, not a finished game.
    replaceTop({ name: "results", result: { quiz, questions, answers, score } });

    if (!user) {
      setAward({ status: "guest" });
      return;
    }
    setAward({ status: "pending" });
    submitAttempt(
      quiz.id,
      questions.map((q, i) => ({ question_id: q.id, chosen: answers[i] ?? null })),
    )
      .then((r) => {
        if (r.xp_total !== null) setUser((u) => (u ? { ...u, xp: r.xp_total as number } : u));
        if (run === runRef.current) setAward({ status: "done", xp: r.xp_awarded, bestBefore: r.best_before });
      })
      .catch(() => {
        if (run === runRef.current) setAward({ status: "error" });
      });
  }

  async function doShare(text: string, quizId: number) {
    await shareLink(text, botLink(quizId));
  }

  async function shareLink(text: string, link: string | null) {
    const outcome = await share(text, link);
    if (outcome === "copied") setToast("Copied — paste it to a friend");
    if (outcome === "failed") setToast("Couldn't share right now");
  }

  async function report(quiz: QuizSummary) {
    if (!(await confirmDialog(`Report “${quiz.title}” as inappropriate? A moderator will review it.`))) return;
    try {
      await reportQuiz(quiz.id, "Inappropriate content");
      setToast("Thanks, a moderator will take a look");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't send the report");
    }
  }

  function removeQuiz(id: number) {
    setQuizzes((qs) => qs?.filter((q) => q.id !== id) ?? null);
    // Leave any screen showing the deleted quiz.
    setStack((st) => st.filter((r) => !("quizId" in r) || r.quizId !== id));
  }

  function renderTop(route: Route) {
    switch (route.name) {
      case "intro":
      case "play": {
        const quiz = findQuiz(route.quizId);
        if (!quiz) {
          return (
            <Screen onBack={pop}>
              <div className="px-4 pt-4">
                <div className="skeleton mb-4 h-20 w-20 rounded-3xl" />
                <div className="skeleton mb-2 h-8 w-3/4" />
                <div className="skeleton h-5 w-1/2" />
              </div>
            </Screen>
          );
        }
        if (route.name === "intro") {
          return (
            <QuizIntroScreen
              quiz={quiz}
              user={user}
              onBack={pop}
              onStart={() => startQuiz(quiz.id)}
              onShare={() => doShare(`Can you beat me at “${quiz.title}”? 🇰🇿`, quiz.id)}
              onReport={() => report(quiz)}
            />
          );
        }
        return (
          <PlayScreen
            key={route.run}
            quiz={quiz}
            onExit={pop}
            onFinish={(qs, answers) => finishQuiz(quiz, qs, answers)}
          />
        );
      }
      case "results": {
        const { quiz, score, questions } = route.result;
        return (
          <ResultsScreen
            result={route.result}
            award={award}
            onRestart={() => startQuiz(quiz.id)}
            onShare={() =>
              doShare(`I scored ${score}/${questions.length} on “${quiz.title}” 🇰🇿 Can you beat me?`, quiz.id)
            }
            onDone={pop}
          />
        );
      }
      case "live":
        return (
          <LiveGameScreen
            code={route.code}
            onExit={() => {
              pop();
              refreshUser();
              setTeachKey((k) => k + 1);
            }}
            onShareCode={(code, title) =>
              shareLink(`Join my live quiz “${title}” 🇰🇿 Game code: ${code}`, liveGameLink(code))
            }
          />
        );
      case "admin":
        return (
          <AdminScreen
            quizzes={quizzes}
            onBack={pop}
            onOpenQuiz={(id) => push({ name: "intro", quizId: id })}
            onDeleted={removeQuiz}
            onToast={setToast}
          />
        );
      case "stats":
        return <QuizStatsScreen quizId={route.quizId} onBack={pop} />;
      case "create":
        return (
          <CreateQuizScreen
            onBack={pop}
            onCreated={(quiz) => {
              setQuizzes((qs) => [...(qs ?? []), quiz]);
              setToast("Quiz published! 🎉");
              replaceTop({ name: "intro", quizId: quiz.id });
            }}
          />
        );
    }
  }

  const covered = stack.length > 0;

  return (
    <div className="relative mx-auto h-full max-w-md overflow-hidden bg-bg">
      <div
        className={`absolute inset-0 flex flex-col ${covered ? "invisible" : ""}`}
        aria-hidden={covered || undefined}
        inert={covered}
      >
        <div className="min-h-0 flex-1">
          {tab === "home" && (
            <HomeScreen
              user={user}
              photoUrl={photoUrl}
              authError={authError}
              quizzes={quizzes}
              error={quizError}
              onRetry={loadQuizzes}
              onRetryAuth={signIn}
              onOpenQuiz={(id) => push({ name: "intro", quizId: id })}
              onCreate={() => push({ name: "create" })}
              onProfile={() => goTab("profile")}
              onJoinLive={(code) => push({ name: "live", code })}
            />
          )}
          {tab === "teach" && user?.role === "teacher" && (
            <TeachScreen
              key={teachKey}
              quizzes={quizzes}
              onHosted={(code) => push({ name: "live", code })}
              onResume={(code) => push({ name: "live", code })}
              onStats={(quizId) => push({ name: "stats", quizId })}
              onToast={setToast}
            />
          )}
          {tab === "leaderboard" && <LeaderboardScreen user={user} onPlay={() => goTab("home")} />}
          {tab === "profile" && (
            <ProfileScreen
              user={user}
              photoUrl={photoUrl}
              authError={authError}
              onRetryAuth={signIn}
              onCreate={() => push({ name: "create" })}
              onOpenQuiz={(id) => push({ name: "intro", quizId: id })}
              onDeleted={removeQuiz}
              onRoleChange={changeRole}
              onModeration={() => push({ name: "admin" })}
            />
          )}
        </div>
        <TabBar active={tab} teacher={user?.role === "teacher"} onChange={goTab} />
      </div>

      {top && (
        <div key={stack.length} className="absolute inset-0 z-10 bg-bg">
          {renderTop(top)}
        </div>
      )}

      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
