import { useCallback, useEffect, useRef, useState } from "react";
import type { LivePlayer, LiveState } from "../../types/quiz";
import { useCountdown, useLiveGame } from "../../hooks/useLiveGame";
import { useBackButton } from "../../hooks/useBackButton";
import { confirmDialog, haptic, setClosingConfirmation } from "../../telegram";
import { OPTION_LABELS, plural } from "../../lib/format";
import { Screen, SectionTitle } from "../ui/Screen";
import { Button, IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Avatar } from "../ui/Avatar";

interface LiveGameScreenProps {
  code: string;
  onExit: () => void;
  onShareCode: (code: string, quizTitle: string) => void;
}

/** Remounting the inner component (new key) is how "Try again" reconnects. */
export function LiveGameScreen(props: LiveGameScreenProps) {
  const [attempt, setAttempt] = useState(0);
  return <LiveGame key={attempt} {...props} onRetry={() => setAttempt((a) => a + 1)} />;
}

function LiveGame({
  code,
  onExit,
  onShareCode,
  onRetry,
}: LiveGameScreenProps & { onRetry: () => void }) {
  const { state, connection, error, send } = useLiveGame(code);
  const seconds = useCountdown(state);
  const status = state?.status;
  const isHost = !!state?.is_host;

  // Telegram asks before closing while a game is running.
  const running = !!status && status !== "finished";
  useEffect(() => {
    setClosingConfirmation(running);
    return () => setClosingConfirmation(false);
  }, [running]);

  // Haptics on phase changes (not on every snapshot).
  const phase = useRef("");
  useEffect(() => {
    if (!state) return;
    const key = `${state.status}:${state.question_index}`;
    if (key === phase.current) return;
    phase.current = key;
    if (state.status === "question") haptic.tap("medium");
    else if (state.status === "reveal" && state.you)
      haptic.notify(state.you.answer === state.reveal?.correct ? "success" : "error");
    else if (state.status === "finished") haptic.notify("success");
  }, [state]);

  const leave = useCallback(async () => {
    if (!state || state.status === "finished") return onExit();
    if (isHost) {
      // In the lobby the game waits; it can be resumed from the Classroom tab.
      if (state.status === "lobby") return onExit();
      if (await confirmDialog("End the game for everyone?")) {
        send({ type: "end" });
        onExit();
      }
      return;
    }
    if (state.status === "lobby" || (await confirmDialog("Leave the game? You can rejoin with the same code."))) {
      onExit();
    }
  }, [state, isHost, send, onExit]);
  useBackButton(leave);

  const topBar = (
    <div className="sticky top-0 z-10 bg-bg px-4 pt-3 pb-2">
      <div className="flex items-center gap-3">
        <IconButton label="Leave game" onClick={leave}>
          <Icon name="close" />
        </IconButton>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[13px] font-bold tracking-wider text-accent uppercase">
            <Icon name="zap" size={14} /> Live · {code}
          </p>
          <p className="truncate font-display text-[17px] font-extrabold">
            {state?.question && status !== "finished"
              ? `Question ${state.question_index + 1} of ${state.question_count}`
              : state?.quiz_title ?? "Joining…"}
          </p>
        </div>
        {seconds !== null && <Countdown seconds={seconds} />}
      </div>
      {seconds !== null && state && (
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
          <div
            className={`h-full rounded-full transition-[width] duration-200 ease-linear ${seconds <= 5 ? "bg-danger" : "bg-accent"}`}
            style={{ width: `${(seconds / state.question_seconds) * 100}%` }}
          />
        </div>
      )}
      {connection === "reconnecting" && (
        <p className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-gold-soft py-1.5 text-[14px] font-semibold" role="status">
          <Icon name="wifiOff" size={16} /> Reconnecting…
        </p>
      )}
    </div>
  );

  if (connection === "failed") {
    return (
      <Screen>
        {topBar}
        <div className="flex flex-col items-center px-6 py-12 text-center" role="alert">
          <div className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-danger-soft text-danger">
            <Icon name="alert" size={28} />
          </div>
          <p className="font-display text-lg font-extrabold">Can't join this game</p>
          <p className="mt-1 max-w-xs text-[15px] text-muted">{error}</p>
          <div className="mt-5 flex gap-2">
            <Button variant="secondary" full={false} onClick={onExit}>Back</Button>
            <Button full={false} onClick={onRetry}><Icon name="retry" size={18} /> Try again</Button>
          </div>
        </div>
      </Screen>
    );
  }

  if (!state) {
    return (
      <Screen>
        {topBar}
        <div className="px-4 pt-6" role="status" aria-label="Joining game">
          <div className="skeleton mx-auto mb-4 h-16 w-64 rounded-2xl" />
          <div className="skeleton mx-auto mb-10 h-5 w-48" />
          {[0, 1, 2].map((i) => <div key={i} className="skeleton mb-2.5 h-14 rounded-2xl" />)}
        </div>
      </Screen>
    );
  }

  return (
    <Screen footer={<Footer state={state} send={send} onExit={onExit} />}>
      {topBar}
      <div key={`${state.status}:${state.question_index}`} className="animate-screen-in px-4 pt-2 pb-6">
        {state.status === "lobby" && (
          <Lobby state={state} onShare={() => onShareCode(state.code, state.quiz_title)} />
        )}
        {(state.status === "question" || state.status === "reveal") && (
          <QuestionView state={state} onAnswer={(option) => send({ type: "answer", option })} />
        )}
        {state.status === "finished" && <Finished state={state} />}
      </div>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Phases
// ---------------------------------------------------------------------------
function Lobby({ state, onShare }: { state: LiveState; onShare: () => void }) {
  return (
    <div className="text-center">
      {state.is_host ? (
        <>
          <p className="mt-2 text-[15px] font-semibold text-muted">Game code</p>
          <div className="my-3 flex justify-center gap-2" aria-label={`Game code ${state.code.split("").join(" ")}`}>
            {state.code.split("").map((ch, i) => (
              <span key={i} className="grid h-16 w-12 place-items-center rounded-2xl bg-surface font-display text-[34px] font-black shadow-card">
                {ch}
              </span>
            ))}
          </div>
          <p className="mx-auto max-w-xs text-[15px] text-muted">
            Players tap <b className="text-ink">Join a live game</b> on the home screen and enter this code.
          </p>
          <button type="button" onClick={onShare} className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent-soft px-4 py-2 font-semibold text-accent active:scale-95">
            <Icon name="share" size={18} /> Share invite link
          </button>
        </>
      ) : (
        <>
          <div className="mt-4 text-5xl" aria-hidden="true">🎉</div>
          <h1 className="mt-2 font-display text-[28px] font-black">You're in!</h1>
          <p className="mt-1 text-[16px] text-muted">
            <b className="text-ink">{state.quiz_title}</b> · {plural(state.question_count, "question")}
          </p>
          <p className="text-[15px] text-muted">Hosted by {state.host_name}</p>
        </>
      )}

      <div className="mt-7 text-left">
        <SectionTitle>Players ({state.players.length})</SectionTitle>
        {state.players.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[15px] text-muted">
            Nobody yet. Share the code to get started.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {state.players.map((p) => (
              <li key={p.id} className={`animate-pop-in flex items-center gap-2 rounded-full bg-surface py-1 pr-3.5 pl-1 shadow-card ${p.connected ? "" : "opacity-50"}`}>
                <Avatar name={p.name} seed={p.id} size={28} />
                <span className="text-[15px] font-semibold">{p.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function QuestionView({ state, onAnswer }: { state: LiveState; onAnswer: (option: number) => void }) {
  const q = state.question!;
  const reveal = state.reveal;
  const mine = state.you?.answer ?? null;
  const total = state.answered_count ?? 0;
  const canAnswer = state.status === "question" && !state.is_host && mine === null;

  return (
    <>
      <p className="mb-2 text-[13px] font-bold tracking-wider text-accent uppercase">
        {state.category || "Question"} · {state.question_index + 1} of {state.question_count}
      </p>
      <h1 className="mb-6 font-display text-[24px] leading-tight font-black" id="live-question">{q.text}</h1>

      <div role={canAnswer ? "radiogroup" : "list"} aria-labelledby="live-question" className="flex flex-col gap-2.5">
        {q.options.map((opt, i) => {
          let tone: "idle" | "picked" | "correct" | "wrong" | "dim" = "idle";
          if (reveal) tone = i === reveal.correct ? "correct" : i === mine ? "wrong" : "dim";
          else if (mine !== null) tone = i === mine ? "picked" : "dim";
          const count = reveal?.counts[i] ?? 0;
          return (
            <button
              key={i}
              type="button"
              role={canAnswer ? "radio" : "listitem"}
              aria-checked={canAnswer ? false : undefined}
              disabled={!canAnswer}
              onClick={() => {
                haptic.tap();
                onAnswer(i);
              }}
              className={`relative flex min-h-[60px] w-full items-center gap-3 overflow-hidden rounded-2xl border-2 px-4 py-3 text-left text-[16px] font-semibold transition-all duration-200 ${TONES[tone]} ${canAnswer ? "active:scale-[0.98]" : ""}`}
            >
              {reveal && total > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 ${tone === "correct" ? "bg-success/15" : "bg-ink/5"}`}
                  style={{ width: `${(count / total) * 100}%` }}
                />
              )}
              <span className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-[15px] font-extrabold ${BADGES[tone]}`}>
                {tone === "correct" ? <Icon name="check" size={18} strokeWidth={3} /> : tone === "wrong" ? <Icon name="close" size={18} strokeWidth={3} /> : OPTION_LABELS[i]}
              </span>
              <span className="relative flex-1 leading-snug">{opt}</span>
              {reveal && <span className="relative font-display font-extrabold tabular-nums text-muted">{count}</span>}
            </button>
          );
        })}
      </div>

      {reveal?.explanation && (
        <p className="mt-4 rounded-2xl bg-surface p-3.5 text-[15px] text-muted shadow-card">{reveal.explanation}</p>
      )}

      {reveal && state.is_host && (
        <div className="mt-6">
          <SectionTitle>Top players</SectionTitle>
          <Standings players={state.players.slice(0, 5)} />
        </div>
      )}
    </>
  );
}

function Finished({ state }: { state: LiveState }) {
  const podium = state.players.slice(0, 3);
  const rest = state.players.slice(3);
  const you = state.you;
  return (
    <div>
      <div className="mt-2 text-center">
        <div className="text-5xl" aria-hidden="true">🏁</div>
        <h1 className="mt-2 font-display text-[28px] font-black">Game over</h1>
        <p className="text-[15px] text-muted">{state.quiz_title}</p>
      </div>

      {you && (
        <div className="mt-5 rounded-3xl bg-accent-soft p-4 text-center">
          <p className="font-display text-[22px] font-black">
            You finished #{you.rank} of {state.players.length}
          </p>
          <p className="mt-1 text-[15px] text-muted">
            {you.points.toLocaleString()} points · {you.correct}/{state.question_count} correct
            {you.xp == null ? " · saving XP…" : you.xp > 0 ? ` · +${you.xp} XP` : " · no new XP (beat your best on this quiz)"}
          </p>
        </div>
      )}

      {podium.length > 0 && (
        <div className="mt-6 flex items-end justify-center gap-2" aria-label="Podium">
          {[podium[1], podium[0], podium[2]].map((p, slot) =>
            p ? (
              <div key={p.id} className="flex w-1/3 flex-col items-center">
                <Avatar name={p.name} seed={p.id} size={slot === 1 ? 56 : 44} />
                <p className="mt-1 max-w-full truncate text-[14px] font-semibold">{p.name}</p>
                <p className="text-[13px] text-muted tabular-nums">{p.points.toLocaleString()}</p>
                <div
                  className={`mt-1.5 grid w-full place-items-center rounded-t-2xl font-display text-2xl font-black ${slot === 1 ? "h-24 bg-gold-soft" : slot === 0 ? "h-16 bg-surface-2" : "h-12 bg-surface-2"}`}
                >
                  {slot === 1 ? "🥇" : slot === 0 ? "🥈" : "🥉"}
                </div>
              </div>
            ) : (
              <div key={`empty-${slot}`} className="w-1/3" />
            ),
          )}
        </div>
      )}

      {rest.length > 0 && (
        <div className="mt-4">
          <Standings players={rest} startRank={4} />
        </div>
      )}
      {state.players.length === 0 && (
        <p className="mt-6 text-center text-muted">Nobody played this time.</p>
      )}
    </div>
  );
}

function Footer({
  state,
  send,
  onExit,
}: {
  state: LiveState;
  send: ReturnType<typeof useLiveGame>["send"];
  onExit: () => void;
}) {
  const players = state.players.length;
  const answered = state.answered_count ?? 0;
  const last = state.question_index + 1 >= state.question_count;

  if (state.status === "finished") return <Button onClick={onExit}>Done</Button>;

  if (state.is_host) {
    if (state.status === "lobby")
      return (
        <Button onClick={() => send({ type: "start" })} disabled={players === 0}>
          {players ? <>Start game · {plural(players, "player")} <Icon name="arrow" size={20} /></> : "Waiting for players…"}
        </Button>
      );
    if (state.status === "question")
      return (
        <>
          <p className="mb-2 text-center text-[15px] font-semibold text-muted tabular-nums">
            {answered} of {plural(players, "player")} answered
          </p>
          <Button variant="secondary" onClick={() => send({ type: "reveal" })}>Reveal answer now</Button>
        </>
      );
    return (
      <Button onClick={() => send({ type: "next" })}>
        {last ? "Show final results" : "Next question"} <Icon name="arrow" size={20} />
      </Button>
    );
  }

  // Player
  const you = state.you;
  if (state.status === "lobby")
    return <Waiting text={`Waiting for ${state.host_name} to start…`} />;
  if (state.status === "question")
    return you?.answer != null ? (
      <Waiting text={`Answer locked in ✓ · ${answered} of ${players} answered`} />
    ) : (
      <p className="flex min-h-[52px] items-center justify-center text-[15px] font-medium text-muted">Tap your answer — faster = more points</p>
    );

  const correct = you?.answer != null && you.answer === state.reveal?.correct;
  const title = you?.answer == null ? "Time's up" : correct ? `Correct! +${you.last_points}` : "Not quite";
  return (
    <div className={`rounded-2xl p-3.5 ${correct ? "bg-success-soft" : "bg-danger-soft"}`} role="status">
      <p className={`font-display text-[20px] font-black ${correct ? "text-success" : "text-danger"}`}>{title}</p>
      {you && (
        <p className="text-[15px] text-muted">
          You're #{you.rank} of {players} · {you.points.toLocaleString()} points
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bits
// ---------------------------------------------------------------------------
const TONES = {
  idle: "border-line bg-surface",
  picked: "border-accent bg-accent-soft",
  correct: "border-success bg-success-soft",
  wrong: "border-danger bg-danger-soft",
  dim: "border-line bg-surface opacity-55",
} as const;

const BADGES = {
  idle: "bg-surface-2 text-muted",
  picked: "bg-accent text-on-accent",
  correct: "bg-success text-white",
  wrong: "bg-danger text-white",
  dim: "bg-surface-2 text-muted",
} as const;

function Countdown({ seconds }: { seconds: number }) {
  const s = Math.ceil(seconds);
  return (
    <span
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full font-display text-[18px] font-black tabular-nums ${s <= 5 ? "bg-danger-soft text-danger" : "bg-surface text-ink shadow-card"}`}
      aria-label={`${s} seconds left`}
      role="timer"
    >
      {s}
    </span>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <p className="flex min-h-[52px] items-center justify-center gap-2.5 text-[15px] font-semibold text-muted" role="status">
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent" />
      </span>
      {text}
    </p>
  );
}

function Standings({ players, startRank = 1 }: { players: LivePlayer[]; startRank?: number }) {
  return (
    <ol className="space-y-2">
      {players.map((p, i) => (
        <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3 shadow-card">
          <span className="w-7 text-center font-display font-black tabular-nums text-muted">{startRank + i}</span>
          <Avatar name={p.name} seed={p.id} size={34} />
          <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
          <span className="font-display font-extrabold tabular-nums">{p.points.toLocaleString()}</span>
        </li>
      ))}
    </ol>
  );
}
