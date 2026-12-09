import { ApiStatus } from '@/components/home/api-status';

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-24">
      <h1 className="text-3xl font-semibold tracking-tight">Study Buddy</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Phase 0 skeleton. The status below is fetched from the NestJS API in the browser with
        TanStack Query + axios, and validated with the Zod schema in <code>core</code>.
      </p>
      <ApiStatus />
    </main>
  );
}
