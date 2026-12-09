'use client';

import { getErrorMessage } from '@/services/api';
import { useHealth } from '@/hooks/queries/use-health';

export function ApiStatus() {
  const { data, error, isPending, isError, isFetching, refetch } = useHealth();

  if (isPending) {
    return <p className="text-zinc-500">Checking API…</p>;
  }

  return (
    <div className="flex flex-col items-start gap-3">
      {isError ? (
        <p className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          API down: {getErrorMessage(error)}
        </p>
      ) : (
        <p className="rounded-md border border-green-300 bg-green-50 px-4 py-3 text-green-800 dark:border-green-800 dark:bg-green-950 dark:text-green-200">
          API {data.status} ({data.service}) at {new Date(data.time).toLocaleTimeString()}
        </p>
      )}
      <button
        type="button"
        onClick={() => refetch()}
        disabled={isFetching}
        className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        {isFetching ? 'Checking…' : 'Check again'}
      </button>
    </div>
  );
}
