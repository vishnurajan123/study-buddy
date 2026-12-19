'use client';

import { useDashboard } from '@/hooks/queries/use-dashboard';
import { useDocuments } from '@/hooks/queries/use-documents';
import { useQuizzes } from '@/hooks/queries/use-quizzes';
import { LastQuiz } from './last-quiz';
import { RecentDocuments } from './recent-documents';
import { ReviewHero } from './review-hero';
import { StreakPanel } from './streak-panel';
import { TodayEmpty } from './today-empty';
import { TopicMastery } from './topic-mastery';
import { LoadError } from '@/components/shared/load-error';

// Everything on Today below the greeting (FR-22), laid out like the Figma "01 Today" screen: the
// review hero, then topic mastery on the left and a column with the streak (not in Figma), the
// last quiz and the newest documents on the right. Phones get one column.
//
// Three reads run side by side: the dashboard (counts, streak, mastery; needs the time zone, so
// it runs in the browser), the documents and the quizzes (the same cached reads as their pages).
export function TodayView() {
  const dashboard = useDashboard();
  const documents = useDocuments();
  const quizzes = useQuizzes();

  const error = dashboard.error ?? documents.error;
  if (error) return <LoadError error={error} onRetry={() => Promise.all([dashboard.refetch(), documents.refetch()])} what="today's overview" />;
  if (!dashboard.data || !documents.data) return <TodaySkeleton />;
  if (documents.data.length === 0) return <TodayEmpty />; // nothing uploaded yet: one clear next step

  const d = dashboard.data;
  return (
    <>
      <ReviewHero dashboard={d} />
      {/* items-start: each panel is as tall as its content (a grid stretches items to the row by default).
          grid-cols-1 on phones = one column of minmax(0, 1fr): without it the implicit column grows to
          the widest content (a long document title), and the page scrolled sideways at 375 px. */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <TopicMastery topics={d.topics} practiceQuizzes={d.practiceQuizzes} />
        <div className="flex flex-col gap-6">
          <StreakPanel streak={d.streak} activity={d.activity} />
          {/* The quiz list is not needed for the rest of the page: it fills in when it arrives. */}
          {quizzes.data && <LastQuiz quiz={quizzes.data[0]} today={d.today} />}
          <RecentDocuments documents={documents.data} />
        </div>
      </div>
    </>
  );
}

function TodaySkeleton() {
  return (
    <div aria-label="Loading today" className="flex flex-col gap-6">
      <div className="h-[260px] animate-pulse rounded-xl bg-sunken" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="h-[420px] animate-pulse rounded-lg bg-sunken" />
        <div className="h-[420px] animate-pulse rounded-lg bg-sunken" />
      </div>
    </div>
  );
}
