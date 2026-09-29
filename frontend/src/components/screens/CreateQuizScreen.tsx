import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DraftQuestion, QuizSummary } from "../../types/quiz";
import { createQuiz } from "../../api";
import { confirmDialog, haptic, setClosingConfirmation } from "../../telegram";
import { CATEGORIES, OPTION_LABELS, plural } from "../../lib/format";
import { Screen } from "../ui/Screen";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";

const MAX_OPTIONS = OPTION_LABELS.length;
const MIN_OPTIONS = 2;

interface CreateQuizScreenProps {
  onBack: () => void;
  onCreated: (quiz: QuizSummary) => void;
}

function emptyQuestion(): DraftQuestion {
  return { text: "", options: ["", "", "", ""], correct_index: 0 };
}

interface QuestionErrors {
  text?: string;
  options?: string;
}

function validate(title: string, questions: DraftQuestion[]) {
  const titleError = title.trim() ? undefined : "Give your quiz a title.";
  const qErrors: QuestionErrors[] = questions.map((q) => {
    const e: QuestionErrors = {};
    if (!q.text.trim()) e.text = "Write the question.";
    const filled = q.options.filter((o) => o.trim()).length;
    if (filled < MIN_OPTIONS) e.options = `Add at least ${MIN_OPTIONS} answers.`;
    else if (!q.options[q.correct_index]?.trim()) e.options = "The answer marked correct is empty.";
    return e;
  });
  const ok = !titleError && qErrors.every((e) => !e.text && !e.options);
  return { ok, titleError, qErrors };
}

/** Drop empty options and re-point correct_index at the same answer. */
function toPayload(q: DraftQuestion): DraftQuestion {
  const kept = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
  return {
    text: q.text.trim(),
    options: kept.map((x) => x.o),
    correct_index: Math.max(0, kept.findIndex((x) => x.i === q.correct_index)),
    explanation: q.explanation?.trim() || undefined,
  };
}

const inputCls =
  "w-full rounded-xl border bg-surface px-3.5 py-3 text-[16px] text-ink placeholder:text-muted/70 focus:outline-none focus:ring-2 focus:ring-accent/40";

export function CreateQuizScreen({ onBack, onCreated }: CreateQuizScreenProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [questions, setQuestions] = useState<DraftQuestion[]>([emptyQuestion()]);
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLElement>(null);

  const dirty =
    !!title.trim() ||
    !!description.trim() ||
    questions.some((q) => q.text.trim() || q.options.some((o) => o.trim()));

  useEffect(() => {
    setClosingConfirmation(dirty);
    return () => setClosingConfirmation(false);
  }, [dirty]);

  const { ok, titleError, qErrors } = validate(title, questions);

  async function back() {
    if (!dirty || (await confirmDialog("Discard this quiz? Your changes will be lost."))) onBack();
  }

  function updateQuestion(qi: number, patch: Partial<DraftQuestion>) {
    setQuestions((qs) => qs.map((q, i) => (i === qi ? { ...q, ...patch } : q)));
  }

  function updateOption(qi: number, oi: number, value: string) {
    setQuestions((qs) =>
      qs.map((q, i) => (i === qi ? { ...q, options: q.options.map((o, j) => (j === oi ? value : o)) } : q)),
    );
  }

  function removeOption(qi: number, oi: number) {
    setQuestions((qs) =>
      qs.map((q, i) => {
        if (i !== qi) return q;
        const options = q.options.filter((_, j) => j !== oi);
        const correct_index =
          q.correct_index === oi ? 0 : q.correct_index > oi ? q.correct_index - 1 : q.correct_index;
        return { ...q, options, correct_index };
      }),
    );
  }

  function addQuestion() {
    haptic.tap();
    setQuestions((qs) => [...qs, emptyQuestion()]);
    // Scroll the new card into view after it renders.
    requestAnimationFrame(() => {
      const el = bodyRef.current;
      el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
  }

  async function publish() {
    if (!ok) {
      setShowErrors(true);
      haptic.notify("error");
      requestAnimationFrame(() =>
        bodyRef.current?.querySelector("[data-invalid=true]")?.scrollIntoView({ behavior: "smooth", block: "center" }),
      );
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      const quiz = await createQuiz({
        title: title.trim(),
        category: category ?? undefined,
        description: description.trim() || undefined,
        questions: questions.map(toPayload),
      });
      haptic.notify("success");
      setClosingConfirmation(false);
      onCreated(quiz);
    } catch (e) {
      haptic.notify("error");
      setSubmitError(e instanceof Error ? e.message : "Failed to publish");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen
      title="New quiz"
      onBack={back}
      bodyRef={bodyRef}
      footer={
        <>
          {submitError && (
            <p className="mb-2 text-center text-[14px] font-medium text-danger" role="alert">
              {submitError}
            </p>
          )}
          <Button onClick={publish} disabled={submitting}>
            {submitting ? "Publishing…" : `Publish · ${plural(questions.length, "question")}`}
          </Button>
        </>
      }
    >
      <div className="space-y-6 px-4 pt-1 pb-8">
        {/* Details */}
        <section className="space-y-4 rounded-3xl bg-surface p-4 shadow-card">
          <Field label="Title" error={showErrors ? titleError : undefined}>
            <input
              className={`${inputCls} ${showErrors && titleError ? "border-danger" : "border-line"}`}
              placeholder="e.g. Cities of Kazakhstan"
              value={title}
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              data-invalid={showErrors && !!titleError}
            />
          </Field>

          <div>
            <p className="mb-2 text-[14px] font-semibold text-muted">Category</p>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const on = category === c.name;
                return (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      haptic.select();
                      setCategory(on ? null : c.name);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[15px] font-semibold transition-colors ${on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-ink"}`}
                  >
                    {c.emoji} {c.name}
                  </button>
                );
              })}
            </div>
          </div>

          <Field label="Description (optional)">
            <textarea
              className={`${inputCls} min-h-20 resize-none border-line`}
              placeholder="What is this quiz about?"
              value={description}
              maxLength={240}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        </section>

        {/* Questions */}
        {questions.map((q, qi) => {
          const err = showErrors ? qErrors[qi] : {};
          return (
            <section key={qi} className="animate-pop-in rounded-3xl bg-surface p-4 shadow-card" aria-label={`Question ${qi + 1}`}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-[17px] font-extrabold">Question {qi + 1}</h2>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setQuestions((qs) => qs.filter((_, i) => i !== qi))}
                    className="-mr-1 grid h-9 w-9 place-items-center rounded-full text-muted active:bg-danger-soft active:text-danger"
                    aria-label={`Remove question ${qi + 1}`}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                )}
              </div>

              <Field error={err.text}>
                <textarea
                  className={`${inputCls} min-h-[72px] resize-none ${err.text ? "border-danger" : "border-line"}`}
                  placeholder="Type your question"
                  value={q.text}
                  onChange={(e) => updateQuestion(qi, { text: e.target.value })}
                  data-invalid={!!err.text}
                  aria-label={`Question ${qi + 1} text`}
                />
              </Field>

              <p className="mt-4 mb-2 text-[14px] font-semibold text-muted">
                Answers <span className="font-normal">— tap the circle to mark the correct one</span>
              </p>
              <div className="space-y-2" role="radiogroup" aria-label={`Correct answer for question ${qi + 1}`} data-invalid={!!err.options}>
                {q.options.map((opt, oi) => {
                  const isCorrect = q.correct_index === oi;
                  return (
                    <div key={oi} className="flex items-center gap-2">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isCorrect}
                        aria-label={`Mark answer ${OPTION_LABELS[oi]} as correct`}
                        onClick={() => {
                          haptic.select();
                          updateQuestion(qi, { correct_index: oi });
                        }}
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 transition-colors ${isCorrect ? "border-success bg-success text-white" : "border-line text-muted"}`}
                      >
                        {isCorrect ? <Icon name="check" size={18} strokeWidth={3} /> : <span className="font-display text-[14px] font-extrabold">{OPTION_LABELS[oi]}</span>}
                      </button>
                      <input
                        className={`${inputCls} ${isCorrect ? "border-success" : "border-line"}`}
                        placeholder={isCorrect ? "Correct answer" : `Answer ${OPTION_LABELS[oi]}`}
                        value={opt}
                        onChange={(e) => updateOption(qi, oi, e.target.value)}
                        aria-label={`Answer ${OPTION_LABELS[oi]}`}
                      />
                      {q.options.length > MIN_OPTIONS && (
                        <button
                          type="button"
                          onClick={() => removeOption(qi, oi)}
                          className="grid h-10 w-8 shrink-0 place-items-center text-muted"
                          aria-label={`Remove answer ${OPTION_LABELS[oi]}`}
                        >
                          <Icon name="close" size={18} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {err.options && <p className="mt-2 text-[14px] font-medium text-danger">{err.options}</p>}

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                {q.options.length < MAX_OPTIONS && (
                  <button
                    type="button"
                    onClick={() => updateQuestion(qi, { options: [...q.options, ""] })}
                    className="inline-flex items-center gap-1 py-1.5 text-[15px] font-semibold text-accent"
                  >
                    <Icon name="plus" size={16} /> Add answer
                  </button>
                )}
                {q.explanation === undefined && (
                  <button
                    type="button"
                    onClick={() => updateQuestion(qi, { explanation: "" })}
                    className="inline-flex items-center gap-1 py-1.5 text-[15px] font-semibold text-accent"
                  >
                    <Icon name="plus" size={16} /> Add explanation
                  </button>
                )}
              </div>
              {q.explanation !== undefined && (
                <Field label="Explanation (optional)" className="mt-3">
                  <textarea
                    className={`${inputCls} min-h-16 resize-none border-line`}
                    placeholder="Shown after answering, e.g. a fun fact"
                    value={q.explanation}
                    onChange={(e) => updateQuestion(qi, { explanation: e.target.value })}
                  />
                </Field>
              )}
            </section>
          );
        })}

        <button
          type="button"
          onClick={addQuestion}
          className="flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-line py-4 font-display text-[16px] font-extrabold text-accent active:scale-[0.99]"
        >
          <Icon name="plus" /> Add question
        </button>
      </div>
    </Screen>
  );
}

function Field({
  label,
  error,
  className = "",
  children,
}: {
  label?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-2 block text-[14px] font-semibold text-muted">{label}</span>}
      {children}
      {error && <span className="mt-1.5 block text-[14px] font-medium text-danger">{error}</span>}
    </label>
  );
}
