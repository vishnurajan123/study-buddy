import type { Metadata } from 'next';
import { PageContainer } from '@/components/layout/page-container';
import { ReviewSession } from '@/components/review/review-session';

export const metadata: Metadata = { title: 'Review' };

// /review: today's spaced review (Phase 6, FR-19). Everything happens in the browser: the queue
// depends on the student's time zone, which only the browser knows.
export default function ReviewPage() {
  return (
    <PageContainer>
      <ReviewSession />
    </PageContainer>
  );
}
