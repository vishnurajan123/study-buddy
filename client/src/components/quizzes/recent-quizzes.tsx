'use client';

import Link from 'next/link';
import type { QuizSummaryDto } from 'core';
import { FormAlert } from '@/components/ui/form-alert';
import { useQuizzes } from '@/hooks/queries/use-quizzes';
import { getErrorMessage } from '@/services/api';

// The newest quizzes on /quizzes: finish one, or look at its results again.
export function RecentQuizzes() {
  const quizzes = useQuizzes();
  if (quizzes.isPending) return null;
  if (quizzes.isError) return <FormAlert>{getErrorMessage(quizzes.error)}</FormAlert>;
  if (quizzes.data.length === 0) return null;
  return (
    <section aria-labelledby="recent-quizzes" className="flex flex-col gap-3">
      <h2 id="recent-quizzes" className="font-heading text-h3">
        Your quizzes
      </h2>
      <ul className="flex flex-col overflow-hidden rounded-lg border border-line bg-card">
        {quizzes.data.map((quiz) => (
          <li key={quiz.id} className="border-b border-line last:border-b-0">
            <Link href={`/quizzes/${quiz.id}`} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pen">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-body font-semibold">{quiz.topicNames.join(', ')}</span>
                <span className="text-caption text-ink-tertiary">
                  {new Date(quiz.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {progress(quiz)}
                </span>
              </span>
              <span className="shrink-0 text-label text-pen">{quiz.answeredCount === quiz.questionCount ? 'See results' : 'Continue'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function progress(quiz: QuizSummaryDto): string {
  if (quiz.answeredCount === quiz.questionCount) return `${quiz.correctCount} of ${quiz.questionCount} correct`;
  if (quiz.answeredCount === 0) return `${quiz.questionCount} questions, not started`;
  return `${quiz.answeredCount} of ${quiz.questionCount} answered`;
}
