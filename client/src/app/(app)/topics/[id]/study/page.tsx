import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageContainer } from '@/components/layout/page-container';
import { StudySession } from '@/components/topics/study-session';

export const metadata: Metadata = { title: 'Study cards' };

// /topics/[id]/study: the topic's cards one at a time (Phase 5). Params inside Suspense, as on the
// topic page.
export default function StudyPage({ params }: PageProps<'/topics/[id]/study'>) {
  return (
    <PageContainer>
      <Suspense fallback={<div className="mx-auto h-[440px] w-full max-w-[760px] animate-pulse rounded-[14px] bg-sunken" />}>
        {params.then(({ id }) => (
          <StudySession topicId={id} />
        ))}
      </Suspense>
    </PageContainer>
  );
}
