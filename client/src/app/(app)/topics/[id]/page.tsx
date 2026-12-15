import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageContainer } from '@/components/layout/page-container';
import { TopicView } from '@/components/topics/topic-view';

export const metadata: Metadata = { title: 'Topic' };

// /topics/[id]: one topic and its flashcards (Phase 5).
//
// With cacheComponents on, a route param is "runtime data": unknown when the page is prerendered at
// build time. So it is read inside <Suspense>: the build renders the fallback into the static shell,
// and the topic fills in per request (Next docs, file-conventions/dynamic-routes, "Without
// generateStaticParams"). params is a Promise; .then() hands the id to the Client Component.
export default function TopicPage({ params }: PageProps<'/topics/[id]'>) {
  return (
    <PageContainer>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-sunken" />}>
        {params.then(({ id }) => (
          <TopicView topicId={id} />
        ))}
      </Suspense>
    </PageContainer>
  );
}
