import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageContainer } from '@/components/layout/page-container';
import { QuizView } from '@/components/quizzes/quiz-view';

export const metadata: Metadata = { title: 'Quiz' };

// /quizzes/[id]: one quiz (FR-17, FR-18). The id is runtime data, read inside <Suspense> (see
// topics/[id]/page.tsx).
export default function QuizPage({ params }: PageProps<'/quizzes/[id]'>) {
  return (
    <PageContainer>
      <Suspense fallback={<div className="mx-auto h-[560px] w-full max-w-[800px] animate-pulse rounded-xl bg-sunken" />}>
        {params.then(({ id }) => (
          <QuizView quizId={id} />
        ))}
      </Suspense>
    </PageContainer>
  );
}
