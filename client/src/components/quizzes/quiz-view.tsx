'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { QuizDto } from 'core';
import { SourceDialog } from '@/components/shared/source-dialog';
import { buttonClasses } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useSubmitAnswer } from '@/hooks/mutations/use-submit-answer';
import { useQuiz } from '@/hooks/queries/use-quiz';
import { getErrorMessage } from '@/services/api';
import { QuestionCard } from './question-card';
import { QuizScore } from './quiz-score';
import { LoadError } from '@/components/shared/load-error';

// /quizzes/[id]: the Figma "05 Quiz" screen. One question at a time, graded as soon as an option is
// chosen (FR-18); the score at the end. Reloading the page keeps every answer: they are saved.
export function QuizView({ quizId }: { quizId: string }) {
  const quiz = useQuiz(quizId);
  if (quiz.isPending) return <div className="mx-auto h-[560px] w-full max-w-[800px] animate-pulse rounded-xl bg-sunken" aria-label="Loading the quiz" />;
  if (quiz.isError) {
    const notFound = { title: 'This quiz does not exist', text: 'It may have been deleted with its document, or the link is wrong.', href: '/quizzes', linkLabel: 'Go to Quizzes' };
    return <LoadError error={quiz.error} onRetry={quiz.refetch} what="the quiz" notFound={notFound} />;
  }
  return <Quiz quiz={quiz.data} />;
}

function Quiz({ quiz }: { quiz: QuizDto }) {
  const { questions } = quiz;
  const firstOpen = questions.findIndex((q) => !q.answer);
  // Start at the first unanswered question; index === questions.length is the score screen.
  const [index, setIndex] = useState(firstOpen === -1 ? questions.length : firstOpen);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const submit = useSubmitAnswer(quiz.id);

  const answered = questions.filter((q) => q.answer);
  const correct = answered.filter((q) => q.answer!.isCorrect).length;
  const question = questions[index];
  const go = (to: number) => {
    submit.reset(); // an error belongs to the question it happened on
    setIndex(Math.max(0, Math.min(to, questions.length)));
  };

  if (questions.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-body text-ink-secondary">This quiz has no questions left: the documents it was made from were deleted.</p>
        <Link href="/quizzes" className={buttonClasses('primary')}>
          New quiz
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6">
      {/* Figma "Header": title and topics; score and one dot per question on the right. */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Link href="/quizzes" className="w-fit text-label text-pen hover:underline">
            ← Quizzes
          </Link>
          <h1 className="font-heading text-h1">{quiz.topics.length === 1 ? `${quiz.topics[0]!.name} quiz` : `Quiz on ${quiz.topics.length} topics`}</h1>
          <p className="text-ink-secondary">{quiz.topics.length === 1 ? `From ${quiz.topics[0]!.documentTitle}` : quiz.topics.map((t) => t.name).join(', ')}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-caption text-ink-secondary">
            {correct} of {answered.length} correct
          </p>
          <ol className="flex gap-1.5" aria-label="Questions">
            {questions.map((q, i) => {
              const state = q.answer ? (q.answer.isCorrect ? 'correct' : 'wrong') : 'not answered';
              const colour = i === index ? 'w-[26px] bg-pen' : q.answer ? (q.answer.isCorrect ? 'bg-mark-green' : 'bg-mark-red') : 'bg-line-strong';
              return (
                <li key={q.id} className="flex">
                  {/* The dots are buttons: jump to any question. A bigger hit area than the 6 px dot. */}
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Question ${i + 1}, ${state}`}
                    aria-current={i === index ? 'step' : undefined}
                    className="flex h-4 items-center focus-visible:outline-2 focus-visible:outline-pen"
                  >
                    <span className={`h-1.5 w-[18px] rounded-full transition-[width] ${colour}`} />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </header>

      {question ? (
        <QuestionCard
          question={question}
          number={index + 1}
          total={questions.length}
          topic={quiz.topics.find((t) => t.id === question.topicId)}
          answering={submit.isPending ? submit.variables.chosenIndex : null}
          onAnswer={(chosenIndex) => submit.mutate({ questionId: question.id, chosenIndex })}
          onShowSource={setSourceId}
          onPrevious={() => go(index - 1)}
          onNext={() => go(index + 1)}
        />
      ) : (
        <QuizScore quiz={quiz} onReview={(i) => go(i)} />
      )}
      {submit.isError && <FormAlert>{getErrorMessage(submit.error)}</FormAlert>}

      <SourceDialog chunkId={sourceId} onClose={() => setSourceId(null)} />
    </div>
  );
}
