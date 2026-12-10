'use client';

import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/services/api';
import { useHealth } from '@/hooks/queries/use-health';

// API health card, styled like the Figma cards (white, line border, lg radius) with a
// status pill like the Figma "Status badge" (Ready = green, Failed = red).
export function ApiStatus() {
  const { data, error, isPending, isError, isFetching, refetch } = useHealth();

  return (
    <section className="flex items-center justify-between gap-6 rounded-lg border border-line bg-card px-6 py-5">
      <div className="flex flex-col gap-2">
        <h2 className="font-heading text-h3">API status</h2>
        {isPending ? (
          <p className="text-body-sm text-ink-secondary">Checking the API…</p>
        ) : isError ? (
          <p className="flex items-center gap-2 text-body-sm text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mark-red-soft px-2 py-[3px] text-caption text-mark-red">
              <span className="size-1.5 rounded-full bg-mark-red" />
              Down
            </span>
            {getErrorMessage(error)}
          </p>
        ) : (
          <p className="flex items-center gap-2 text-body-sm text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mark-green-soft px-2 py-[3px] text-caption text-mark-green">
              <span className="size-1.5 rounded-full bg-mark-green" />
              {data.status === 'ok' ? 'Ready' : data.status}
            </span>
            {data.service}, checked at {new Date(data.time).toLocaleTimeString()}
          </p>
        )}
      </div>
      <Button variant="secondary" onClick={() => refetch()} disabled={isFetching}>
        {isFetching ? 'Checking…' : 'Check again'}
      </Button>
    </section>
  );
}
