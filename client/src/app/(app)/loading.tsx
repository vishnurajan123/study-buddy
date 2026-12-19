import { PageContainer } from '@/components/layout/page-container';

// Shown at once when the student moves to another page of (app), while that page's code and
// server part arrive (Next wraps each page in <Suspense> with this as the fallback). The sidebar
// stays; only the main column shows these grey blocks. Each page then shows its own skeletons
// while its data loads.
export default function Loading() {
  return (
    <PageContainer>
      <div aria-label="Loading the page" className="flex flex-col gap-6">
        <div className="h-10 w-64 max-w-full animate-pulse rounded-md bg-sunken" />
        <div className="h-48 animate-pulse rounded-lg bg-sunken" />
        <div className="h-48 animate-pulse rounded-lg bg-sunken" />
      </div>
    </PageContainer>
  );
}
