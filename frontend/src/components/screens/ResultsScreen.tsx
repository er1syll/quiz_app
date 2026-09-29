import { useEffect } from "react";
import type { PlayResult, XpAward } from "../../types/quiz";
import { haptic } from "../../telegram";
import { scoreVerdict } from "../../lib/format";
import { CircularProgress } from "../ui/CircularProgress";
import { Screen, SectionTitle } from "../ui/Screen";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";

interface ResultsScreenProps {
  result: PlayResult;
  award: XpAward;
  onRestart: () => void;
  onShare: () => void;
  onDone: () => void;
}

export function ResultsScreen({ result, award, onRestart, onShare, onDone }: ResultsScreenProps) {
  const { quiz, questions, answers, score } = result;
  const total = questions.length;
  const pct = total ? score / total : 0;
  const verdict = scoreVerdict(pct);

  useEffect(() => {
    haptic.notify(pct >= 0.6 ? "success" : "warning");
  }, [pct]);

  return (
    <Screen
      onBack={onDone}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" onClick={onShare} className="flex-1" aria-label="Share result">
            <Icon name="share" size={20} /> Share
          </Button>
          <Button onClick={onRestart} className="flex-[1.4]">
            <Icon name="retry" size={20} /> Play again
          </Button>
        </div>
      }
    >
      <div className="px-4 pt-6 pb-8">
        <div className="flex flex-col items-center text-center">
          <p className="mb-4 text-[14px] font-semibold text-muted">{quiz.title}</p>
          <CircularProgress score={score} total={total} />
          <h1 className="mt-5 font-display text-[28px] font-black">
            {verdict.title} {pct === 1 && "🏆"}
          </h1>
          <p className="mt-1 max-w-xs text-[16px] text-muted">{verdict.message}</p>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2.5">
          <Stat value={String(score)} label="Correct" tone="text-success" />
          <Stat value={String(total - score)} label="Wrong" tone="text-danger" />
          <XpStat award={award} />
        </div>
        {award.status === "done" && award.bestBefore > 0 && (
          <p className="mt-3 rounded-2xl bg-surface px-4 py-3 text-center text-[15px] text-muted shadow-card">
            {award.xp > 0
              ? `New best! You beat your previous ${award.bestBefore}/${total}.`
              : `Your best here is ${award.bestBefore}/${total}. XP is only for beating it.`}
          </p>
        )}

        <div className="mt-8">
          <SectionTitle>Your answers</SectionTitle>
          <ol className="space-y-2.5">
            {questions.map((q, i) => {
              const a = answers[i];
              const ok = a === q.correct;
              return (
                <li key={q.id} className="rounded-2xl bg-surface p-4 shadow-card">
                  <div className="flex gap-3">
                    <span
                      className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-white ${ok ? "bg-success" : "bg-danger"}`}
                      aria-label={ok ? "Correct" : "Wrong"}
                    >
                      <Icon name={ok ? "check" : "close"} size={14} strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">
                        {i + 1}. {q.question}
                      </p>
                      {!ok && a != null && (
                        <p className="mt-1.5 text-[15px] text-danger line-through decoration-1">{q.options[a]}</p>
                      )}
                      <p className="mt-1 text-[15px] font-semibold text-success">{q.options[q.correct]}</p>
                      {q.explanation && <p className="mt-1 text-[14px] text-muted">{q.explanation}</p>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={onDone} className="mt-5 w-full py-3 text-[15px] font-semibold text-muted">
            Back to quizzes
          </button>
        </div>
      </div>
    </Screen>
  );
}

function Stat({ value, label, tone }: { value: string; label: string; tone: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl bg-surface py-3.5 shadow-card">
      <span className={`font-display text-[24px] leading-none font-black tabular-nums ${tone}`}>{value}</span>
      <span className="mt-1.5 text-[13px] text-muted">{label}</span>
    </div>
  );
}

function XpStat({ award }: { award: XpAward }) {
  return (
    <div className="flex flex-col items-center rounded-2xl bg-gold-soft py-3.5">
      {award.status === "pending" ? (
        <span className="skeleton h-6 w-12" aria-label="Saving XP" />
      ) : (
        <span className="font-display text-[24px] leading-none font-black tabular-nums">
          {award.status === "done" ? `+${award.xp}` : "—"}
        </span>
      )}
      <span className="mt-1.5 text-[13px] text-muted">
        {award.status === "guest" ? "Guest: no XP" : award.status === "error" ? "Not saved" : "XP earned"}
      </span>
    </div>
  );
}
