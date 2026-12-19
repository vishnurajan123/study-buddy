'use client';

import { useEffect } from 'react';
import { PageContainer } from '@/components/layout/page-container';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';

// The safety net for a page that crashes while rendering (a bug, not a failed request: those are
// shown by each page with LoadError). Next wraps every page of (app) in a React error boundary with
// this as the fallback, so the sidebar stays and the student can go elsewhere or try again.
// Like an ErrorBoundary around a stack navigator's screens in React Native.
//
// `retry` re-renders the page (and refetches its server parts); the error itself is not shown in
// production, Next replaces it with a generic message and a `digest` id that matches the server log.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PageContainer>
      <section className="flex max-w-[520px] flex-col items-start gap-4">
        <h1 className="font-heading text-h2">Something went wrong on this page</h1>
        <FormAlert>This page hit an error. Trying again usually helps; if it keeps happening, reload the browser tab.</FormAlert>
        <Button onClick={() => retry()}>Try again</Button>
      </section>
    </PageContainer>
  );
}
