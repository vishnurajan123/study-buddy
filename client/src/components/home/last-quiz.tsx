'use client';

import Link from 'next/link';
import type { QuizSummaryDto } from 'core';
import { buttonClasses } from '@/components/ui/button';

// Figma "Last quiz" on the Today screen: the newest quiz, its score (or how far you got) and a
// button to open it. `today` is the student's date from the dashboard, for "Today"/"Yesterday".

const localDay = (iso: string) => new Intl.DateTimeFormat('en-CA').format(new Date(iso)); // YYYY-MM-DD, browser's zone

function when(createdAt: string, today: string) {
  const day = localDay(createdAt);
  if (day === today) return 'Today';
  const yesterday = new Date(`${today}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (day === yesterday.toISOString().slice(0, 10)) return 'Yesterday';
  return new Date(createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function LastQuiz({ quiz, today }: { quiz: QuizSummaryDto | undefined; today: string }) {
  return (
    <section aria-labelledby="last-quiz-title" className="flex flex-col gap-3 rounded-lg bg-card p-6 shadow-[0_4px_6px_#1a1f3b0f,0_1px_1px_#1a1f3b0f]">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="last-quiz-title" className="font-heading text-h3">
          Last quiz
        </h2>
        {quiz && <span className="text-caption text-ink-tertiary">{when(quiz.createdAt, today)}</span>}
      </div>
      {quiz ? <QuizSummary quiz={quiz} /> : <NoQuiz />}
    </section>
  );
}

function QuizSummary({ quiz }: { quiz: QuizSummaryDto }) {
  const finished = quiz.answeredCount === quiz.questionCount;
  const wrong = quiz.answeredCount - quiz.correctCount;
  const on = `${quiz.kind === 'practice' ? 'practice on' : 'on'} ${quiz.topicNames.join(', ')}`;
  return (
    <>
      <p className="flex min-w-0 items-baseline gap-2.5">
        <span className="font-heading text-h1 text-ink">
          {finished ? quiz.correctCount : quiz.answeredCount}/{quiz.questionCount}
        </span>
        <span className="truncate text-body text-ink-secondary">{finished ? on : `answered, ${on}`}</span>
      </p>
      <p className="text-body-sm text-ink-secondary">
        {!finished
          ? 'Not finished yet: the rest of the questions are waiting.'
          : wrong === 0
            ? 'Every answer right.'
            : `${wrong} wrong. Each answer moves the topic's mastery, and weak topics get extra review.`}
      </p>
      <div>
        <Link href={`/quizzes/${quiz.id}`} className={buttonClasses('secondary')}>
          {finished ? 'Open quiz' : 'Continue quiz'}
        </Link>
      </div>
    </>
  );
}

function NoQuiz() {
  return (
    <>
      <p className="text-body-sm text-ink-secondary">No quizzes yet. A quiz asks 10 questions from the topics you pick, each with the page it came from.</p>
      <div>
        <Link href="/quizzes" className={buttonClasses('secondary')}>
          Make a quiz
        </Link>
      </div>
    </>
  );
}
