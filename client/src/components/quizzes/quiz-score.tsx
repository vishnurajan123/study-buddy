import Link from 'next/link';
import type { QuizDto } from 'core';
import { Button, buttonClasses } from '@/components/ui/button';

// The end of a quiz: the score, how each topic went, and where to go next. Topics with a wrong
// answer link to their cards (spaced review of exactly those is Phase 6).
export function QuizScore({ quiz, onReview }: { quiz: QuizDto; onReview: (index: number) => void }) {
  const { questions } = quiz;
  const correct = questions.filter((q) => q.answer?.isCorrect).length;
  const open = questions.findIndex((q) => !q.answer);
  const byTopic = quiz.topics.map((topic) => {
    const own = questions.filter((q) => q.topicId === topic.id);
    return { ...topic, total: own.length, correct: own.filter((q) => q.answer?.isCorrect).length, wrong: own.filter((q) => q.answer && !q.answer.isCorrect).length };
  });

  return (
    <section className="flex flex-col gap-6 rounded-xl border border-line bg-card p-5 shadow-[0_4px_6px_#1a1f3b0f,0_1px_1px_#1a1f3b0f] sm:p-8">
      <div className="flex flex-col gap-1">
        <p className="text-caption text-ink-tertiary">Your score</p>
        <h2 className="font-heading text-h1">
          {correct} of {questions.length} right
        </h2>
        {open !== -1 && (
          <p className="text-body text-ink-secondary">
            {questions.filter((q) => !q.answer).length} not answered yet.{' '}
            <button type="button" onClick={() => onReview(open)} className="text-pen underline-offset-2 hover:underline">
              Answer them
            </button>
          </p>
        )}
      </div>

      <ul className="flex flex-col gap-2">
        {byTopic.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line px-4 py-3">
            <span className="flex min-w-0 flex-col">
              <span className="text-body font-semibold">{t.name}</span>
              <span className="text-caption text-ink-tertiary">
                {t.correct} of {t.total} right · {t.documentTitle}
              </span>
            </span>
            {t.wrong > 0 && (
              <Link href={`/topics/${t.id}`} className="text-label text-pen hover:underline">
                Study this topic
              </Link>
            )}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Link href="/quizzes" className={buttonClasses('primary')}>
          New quiz
        </Link>
        <Button variant="secondary" onClick={() => onReview(0)}>
          Go through the questions
        </Button>
      </div>
    </section>
  );
}
