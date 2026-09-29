import { useEffect } from "react";
import type { QuizSummary, User } from "../../types/quiz";
import { fetchQuestions } from "../../api";
import { categoryEmoji, estimateMinutes, plural, XP_PER_CORRECT } from "../../lib/format";
import { Screen } from "../ui/Screen";
import { Button, IconButton } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";

interface QuizIntroScreenProps {
  quiz: QuizSummary;
  user: User | null;
  onBack: () => void;
  onStart: () => void;
  onShare: () => void;
  onReport: () => void;
}

export function QuizIntroScreen({ quiz, user, onBack, onStart, onShare, onReport }: QuizIntroScreenProps) {
  // Warm the cache so Start is instant.
  useEffect(() => {
    fetchQuestions(quiz.id).catch(() => {});
  }, [quiz.id]);

  const empty = quiz.question_count === 0;
  const mine = quiz.creator_id !== null && quiz.creator_id === user?.id;
  const by = mine ? "you" : quiz.creator_name;
  // Official quizzes (no creator) and your own can't be reported.
  const canReport = !!user && !mine && quiz.creator_id !== null;

  return (
    <Screen
      onBack={onBack}
      actions={
        <>
          {canReport && (
            <IconButton label="Report quiz" onClick={onReport}>
              <Icon name="flag" />
            </IconButton>
          )}
          <IconButton label="Share quiz" onClick={onShare}>
            <Icon name="share" />
          </IconButton>
        </>
      }
      footer={
        <Button onClick={onStart} disabled={empty}>
          {empty ? "No questions yet" : <>Start quiz <Icon name="arrow" size={20} /></>}
        </Button>
      }
    >
      <div className="px-5 pt-4 pb-8">
        <div className="mb-5 grid h-20 w-20 place-items-center rounded-3xl bg-accent-soft text-[44px]" aria-hidden="true">
          {categoryEmoji(quiz.category)}
        </div>
        {quiz.category && (
          <p className="mb-1 text-[13px] font-bold tracking-wider text-accent uppercase">{quiz.category}</p>
        )}
        <h1 className="font-display text-[30px] leading-[1.1] font-black">{quiz.title}</h1>
        {by && <p className="mt-1.5 text-[15px] text-muted">Created by {by}</p>}
        {quiz.description && <p className="mt-4 text-[16px] leading-relaxed">{quiz.description}</p>}

        <ul className="mt-6 grid grid-cols-3 gap-2.5">
          <Fact icon="help" value={String(quiz.question_count)} label={quiz.question_count === 1 ? "question" : "questions"} />
          <Fact icon="clock" value={`~${estimateMinutes(quiz.question_count)}`} label="minutes" />
          <Fact icon="star" value={`+${XP_PER_CORRECT}`} label="XP per new best" />
        </ul>

        <div className="mt-6 rounded-2xl bg-surface p-4 text-[15px] shadow-card">
          <p className="mb-2 font-semibold">How it works</p>
          <ul className="space-y-1.5 text-muted">
            <li>• Tap an answer. You'll see right away if it's correct.</li>
            <li>• Earn {plural(XP_PER_CORRECT, "XP", "XP")} for every correct answer above your best score on this quiz.</li>
            <li>• Review every answer at the end.</li>
          </ul>
          {!user && (
            <p className="mt-3 rounded-xl bg-gold-soft px-3 py-2 text-[14px]">
              You're not signed in, so XP won't be saved this time.
            </p>
          )}
        </div>
      </div>
    </Screen>
  );
}

function Fact({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <li className="flex flex-col items-center rounded-2xl bg-surface px-2 py-3.5 text-center shadow-card">
      <Icon name={icon} size={20} className={icon === "star" ? "text-gold" : "text-accent"} />
      <span className="mt-1.5 font-display text-[22px] leading-none font-black tabular-nums">{value}</span>
      <span className="mt-1 text-[13px] text-muted">{label}</span>
    </li>
  );
}
