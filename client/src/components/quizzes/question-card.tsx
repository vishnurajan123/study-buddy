'use client';

import { useEffect, useRef } from 'react';
import type { QuizQuestionDto } from 'core';
import { Button } from '@/components/ui/button';
import { Citation } from '@/components/ui/citation';

// Figma "Question card" (05 Quiz): the question, its options, and once answered, which was right,
// why, and the page it comes from (FR-18). Choosing an option sends it at once: grading is instant.
type QuestionCardProps = {
  question: QuizQuestionDto;
  number: number; // 1-based
  total: number;
  topic: { name: string; documentTitle: string } | undefined;
  answering: number | null; // the option being sent, if any
  onAnswer: (chosenIndex: number) => void;
  onShowSource: (chunkId: string) => void;
  onPrevious: () => void;
  onNext: () => void;
};

export function QuestionCard({ question, number, total, topic, answering, onAnswer, onShowSource, onPrevious, onNext }: QuestionCardProps) {
  const { answer } = question;
  const heading = useRef<HTMLHeadingElement>(null);
  // A new question: move the focus to it, so keyboard and screen-reader users start from its top
  // instead of staying on the "Next question" button of the last one.
  useEffect(() => heading.current?.focus(), [question.id]);

  const kind = question.type === 'mcq' ? 'multiple choice' : 'true or false';
  return (
    <section className="flex flex-col gap-5 rounded-xl border border-line bg-card p-5 shadow-[0_4px_6px_#1a1f3b0f,0_1px_1px_#1a1f3b0f] sm:p-8">
      <p className="text-caption text-ink-tertiary">
        Question {number} of {total}, {kind}
      </p>
      <h2 ref={heading} tabIndex={-1} className="font-heading text-h2 outline-none">
        {question.prompt}
      </h2>

      <ul className="flex flex-col gap-2.5" aria-label="Options">
        {question.options.map((option, i) => (
          <li key={i}>
            <Option
              label={question.type === 'mcq' ? 'ABCD'[i]! : option[0]!}
              text={option}
              state={optionState(question, i, answering)}
              disabled={answer !== null || answering !== null}
              onClick={() => onAnswer(i)}
            />
          </li>
        ))}
      </ul>

      {/* Read out when the grade arrives: right or wrong, and the right answer. */}
      <p className="sr-only" aria-live="polite">
        {answer && (answer.isCorrect ? 'Correct.' : `Not quite. The answer is ${question.options[answer.correctIndex]}.`)}
      </p>

      {answer && (
        <div className="flex flex-col gap-2.5 rounded-lg bg-paper p-5">
          <h3 className="font-heading text-h3">
            {answer.isCorrect ? 'Right. ' : ''}Why it&apos;s {question.type === 'mcq' ? `“${question.options[answer.correctIndex]}”` : question.options[answer.correctIndex]!.toLowerCase()}
          </h3>
          <p className="text-body text-ink-secondary">{answer.explanation}</p>
          <div className="flex flex-wrap items-center gap-2">
            {answer.chunkId ? <Citation page={answer.sourcePage} onClick={() => onShowSource(answer.chunkId!)} /> : <span className="text-caption">p.{answer.sourcePage}</span>}
            {topic && (
              <span className="text-caption text-ink-tertiary">
                {topic.documentTitle}, {topic.name}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <Button variant="secondary" onClick={onPrevious} disabled={number === 1}>
          Previous
        </Button>
        <Button variant={answer ? 'primary' : 'ghost'} onClick={onNext}>
          {number === total ? 'See your score' : answer ? 'Next question' : 'Skip for now'}
        </Button>
      </div>
    </section>
  );
}

type OptionState = 'open' | 'sending' | 'correct' | 'chosen-correct' | 'wrong' | 'other';

function optionState(question: QuizQuestionDto, i: number, answering: number | null): OptionState {
  const { answer } = question;
  if (!answer) return answering === i ? 'sending' : 'open';
  if (i === answer.correctIndex) return answer.chosenIndex === i ? 'chosen-correct' : 'correct';
  return answer.chosenIndex === i ? 'wrong' : 'other';
}

const STYLES: Record<OptionState, { row: string; badge: string; note?: string }> = {
  open: { row: 'border-line-strong hover:border-pen hover:bg-pen-soft', badge: 'border border-line-strong text-ink-secondary' },
  sending: { row: 'border-pen bg-pen-soft', badge: 'border border-pen text-pen' },
  correct: { row: 'border-mark-green bg-mark-green-soft', badge: 'bg-mark-green text-white', note: 'Correct answer' },
  'chosen-correct': { row: 'border-mark-green bg-mark-green-soft', badge: 'bg-mark-green text-white', note: 'Your answer' },
  wrong: { row: 'border-mark-red bg-mark-red-soft', badge: 'bg-mark-red text-white', note: 'Your answer' },
  other: { row: 'border-line opacity-60', badge: 'border border-line-strong text-ink-tertiary' },
};

// Figma "Option A..D": a letter badge, the text, and after grading a ✓ or ✗ with "Your answer" or
// "Correct answer". Colour is never the only signal: the icon and the words say it too.
function Option({ label, text, state, disabled, onClick }: { label: string; text: string; state: OptionState; disabled: boolean; onClick: () => void }) {
  const style = STYLES[state];
  const icon = state === 'correct' || state === 'chosen-correct' ? <Check /> : state === 'wrong' ? <Cross /> : label;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-3.5 rounded-md border-[1.5px] px-[15px] py-[15px] text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen disabled:cursor-default ${style.row}`}
    >
      <span aria-hidden className={`flex size-[30px] shrink-0 items-center justify-center rounded-full text-label ${style.badge}`}>
        {icon}
      </span>
      <span className="flex-1 text-body-lg">{text}</span>
      {style.note && <span className={`shrink-0 text-caption font-semibold ${state === 'wrong' ? 'text-mark-red' : 'text-mark-green'}`}>{style.note}</span>}
      {state === 'sending' && <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-pen-soft border-t-pen motion-reduce:animate-none" />}
    </button>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8.5l3.2 3.2L13 4.8" />
    </svg>
  );
}

function Cross() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}
