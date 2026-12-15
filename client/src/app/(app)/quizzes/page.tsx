import type { Metadata } from 'next';
import { PageContainer } from '@/components/layout/page-container';
import { NewQuiz } from '@/components/quizzes/new-quiz';
import { RecentQuizzes } from '@/components/quizzes/recent-quizzes';

export const metadata: Metadata = { title: 'Quizzes' };

// /quizzes: make a quiz from chosen topics (FR-17), and the recent ones.
export default function QuizzesPage() {
  return (
    <PageContainer>
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-h1">Quizzes</h1>
        <p className="text-ink-secondary">Questions from your own notes. Each answer is graded at once, with the page that explains it.</p>
      </header>
      <NewQuiz />
      <RecentQuizzes />
    </PageContainer>
  );
}
