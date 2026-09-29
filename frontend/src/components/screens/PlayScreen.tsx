import { useCallback, useEffect, useRef, useState } from "react";
import type { Answers, Question, QuizSummary } from "../../types/quiz";
import { fetchQuestions } from "../../api";
import { confirmDialog, haptic, setClosingConfirmation } from "../../telegram";
import { OPTION_LABELS } from "../../lib/format";
import { useBackButton } from "../../hooks/useBackButton";
import { Screen, ErrorState } from "../ui/Screen";
import { Button, IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";

interface PlayScreenProps {
  quiz: QuizSummary;
  onExit: () => void;
  onFinish: (questions: Question[], answers: Answers) => void;
}

export function PlayScreen({ quiz, onExit, onFinish }: PlayScreenProps) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>([]);
  const bodyRef = useRef<HTMLElement>(null);

  const load = useCallback(() => {
    setError(null);
    fetchQuestions(quiz.id)
      .then((qs) => (qs.length ? setQuestions(qs) : setError("This quiz has no questions yet.")))
      .catch((e: Error) => setError(e.message));
  }, [quiz.id]);

  useEffect(load, [load]);

  // Ask before Telegram closes the app mid-quiz.
  const started = answers.length > 0;
  useEffect(() => {
    setClosingConfirmation(started);
    return () => setClosingConfirmation(false);
  }, [started]);

  const question = questions?.[index];
  const picked = answers[index];
  const revealed = picked !== undefined && picked !== null;
  const isLast = questions ? index + 1 >= questions.length : false;

  const exit = useCallback(async () => {
    if (!started || (await confirmDialog("Leave the quiz? Your progress will be lost."))) onExit();
  }, [started, onExit]);
  // Telegram's header back = the same as the in-app ✕ (confirm if started).
  useBackButton(exit);

  const pick = useCallback(
    (option: number) => {
      if (!question || revealed) return;
      haptic.notify(option === question.correct ? "success" : "error");
      setAnswers((a) => {
        const next = [...a];
        next[index] = option;
        return next;
      });
    },
    [question, revealed, index],
  );

  const next = useCallback(() => {
    if (!questions || !revealed) return;
    haptic.tap();
    if (isLast) onFinish(questions, answers);
    else setIndex((i) => i + 1);
  }, [questions, revealed, isLast, answers, onFinish]);

  // New question: back to the top.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [index]);

  // Keyboard: 1–6 / A–F to answer, Enter or → for next.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!question || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toUpperCase();
      const byNumber = Number(key) - 1;
      const byLetter = OPTION_LABELS.indexOf(key);
      const opt = byNumber >= 0 && byNumber < 6 ? byNumber : byLetter;
      if (opt >= 0 && opt < question.options.length) pick(opt);
      else if (e.key === "Enter" || e.key === "ArrowRight") next();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question, pick, next]);

  const topBar = (
    <div className="sticky top-0 z-10 flex items-center gap-3 bg-bg px-4 pt-3 pb-3">
      <IconButton label="Leave quiz" onClick={exit}>
        <Icon name="close" />
      </IconButton>
      {questions ? (
        <Progress questions={questions} answers={answers} index={index} />
      ) : (
        <div className="skeleton h-2.5 flex-1 rounded-full" />
      )}
      <span className="w-12 shrink-0 text-right font-display font-extrabold tabular-nums text-muted">
        {questions ? `${index + 1}/${questions.length}` : ""}
      </span>
    </div>
  );

  if (error) {
    return (
      <Screen>
        {topBar}
        <ErrorState message={error} onRetry={load} />
      </Screen>
    );
  }

  if (!questions || !question) {
    return (
      <Screen>
        {topBar}
        <div className="px-4 pt-3" role="status" aria-label="Loading questions">
          <div className="skeleton mb-2 h-4 w-24" />
          <div className="skeleton mb-8 h-20" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton mb-3 h-16 rounded-2xl" />
          ))}
        </div>
      </Screen>
    );
  }

  const correct = revealed && picked === question.correct;

  return (
    <Screen
      bodyRef={bodyRef}
      footer={
        revealed ? (
          <div className="animate-pop-in">
            <Feedback correct={correct} question={question} />
            <Button onClick={next} className="mt-3">
              {isLast ? "See results" : "Next question"} <Icon name="arrow" size={20} />
            </Button>
          </div>
        ) : (
          <p className="flex min-h-[52px] items-center justify-center text-[15px] font-medium text-muted">
            Tap the answer you think is right
          </p>
        )
      }
    >
      {topBar}

      <div key={index} className="animate-screen-in px-4 pt-3 pb-6">
        <p className="mb-2 text-[13px] font-bold tracking-wider text-accent uppercase">
          {quiz.category || "Question"} · {index + 1} of {questions.length}
        </p>
        <h1 className="mb-6 font-display text-[24px] leading-tight font-black" id="question-text">
          {question.question}
        </h1>

        <div role="radiogroup" aria-labelledby="question-text" className="flex flex-col gap-2.5">
          {question.options.map((opt, i) => (
            <Option
              key={i}
              label={OPTION_LABELS[i]}
              text={opt}
              state={
                !revealed
                  ? "idle"
                  : i === question.correct
                    ? "correct"
                    : i === picked
                      ? "wrong"
                      : "dim"
              }
              onClick={() => pick(i)}
            />
          ))}
        </div>
      </div>
    </Screen>
  );
}

function Progress({ questions, answers, index }: { questions: Question[]; answers: Answers; index: number }) {
  // Segments read nicely up to ~20 questions; beyond that use one bar.
  if (questions.length > 20) {
    const pct = ((index + (answers[index] != null ? 1 : 0)) / questions.length) * 100;
    return (
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
    );
  }
  return (
    <div className="flex flex-1 gap-1" aria-hidden="true">
      {questions.map((q, i) => {
        const a = answers[i];
        const color =
          a == null
            ? i === index
              ? "bg-accent/40"
              : "bg-surface-2"
            : a === q.correct
              ? "bg-success"
              : "bg-danger";
        return <div key={i} className={`h-2.5 flex-1 rounded-full transition-colors duration-300 ${color}`} />;
      })}
    </div>
  );
}

type OptionState = "idle" | "correct" | "wrong" | "dim";

const OPTION_STYLES: Record<OptionState, { box: string; badge: string }> = {
  idle: { box: "border-line bg-surface active:scale-[0.98] active:border-accent", badge: "bg-surface-2 text-muted" },
  correct: { box: "border-success bg-success-soft", badge: "bg-success text-white" },
  wrong: { box: "border-danger bg-danger-soft", badge: "bg-danger text-white" },
  dim: { box: "border-line bg-surface opacity-55", badge: "bg-surface-2 text-muted" },
};

function Option({
  label,
  text,
  state,
  onClick,
}: {
  label: string;
  text: string;
  state: OptionState;
  onClick: () => void;
}) {
  const s = OPTION_STYLES[state];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={state === "correct" || state === "wrong"}
      aria-disabled={state !== "idle"}
      onClick={onClick}
      className={`flex min-h-[60px] w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-[16px] font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-accent ${s.box}`}
    >
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-[15px] font-extrabold ${s.badge}`}>
        {state === "correct" ? <Icon name="check" size={18} strokeWidth={3} /> : state === "wrong" ? <Icon name="close" size={18} strokeWidth={3} /> : label}
      </span>
      <span className="leading-snug">{text}</span>
    </button>
  );
}

function Feedback({ correct, question }: { correct: boolean; question: Question }) {
  return (
    <div className={`rounded-2xl p-3.5 ${correct ? "bg-success-soft" : "bg-danger-soft"}`} role="status">
      <p className={`flex items-center gap-2 font-display text-[18px] font-black ${correct ? "text-success" : "text-danger"}`}>
        <Icon name={correct ? "check" : "close"} size={20} strokeWidth={3} />
        {correct ? "Correct!" : "Not quite"}
      </p>
      {!correct && (
        <p className="mt-1 text-[15px]">
          The answer is <b>{question.options[question.correct]}</b>.
        </p>
      )}
      {question.explanation && <p className="mt-1 text-[15px] text-muted">{question.explanation}</p>}
    </div>
  );
}
