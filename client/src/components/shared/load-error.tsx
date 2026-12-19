'use client';

import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { getErrorMessage, isNotFound } from '@/services/api';
import { NotFoundPanel } from './not-found-panel';

type NotFound = { title: string; text: string; href?: string; linkLabel?: string };

// What a page shows when a read fails. Two different situations:
// - Nothing to show (404/400 for an id in the URL, and `notFound` given): "not found" with a link
//   back. "Try again" would fail the same way forever.
// - Anything else (the API is down, a 500, no network): the message and "Try again", which reruns
//   the query (TanStack Query's refetch). The query client already retried twice before this.
export function LoadError({ error, onRetry, what, notFound }: { error: unknown; onRetry: () => unknown; what: string; notFound?: NotFound }) {
  if (notFound && isNotFound(error)) {
    return (
      <NotFoundPanel title={notFound.title} href={notFound.href} linkLabel={notFound.linkLabel}>
        {notFound.text}
      </NotFoundPanel>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <FormAlert>
        Could not load {what}: {getErrorMessage(error)}
      </FormAlert>
      <Button variant="secondary" onClick={() => onRetry()}>
        Try again
      </Button>
    </div>
  );
}
