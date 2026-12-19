import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClasses } from '@/components/ui/button';

// "There is nothing here", with one way out. Used for unknown URLs (app/not-found.tsx) and for a
// topic, quiz or document id the API does not know (LoadError). A Server Component: no state.
export function NotFoundPanel({ title, children, href = '/', linkLabel = 'Go to Today' }: { title: string; children: ReactNode; href?: string; linkLabel?: string }) {
  return (
    <section className="flex w-full max-w-[520px] flex-col items-start gap-4 rounded-lg border border-line bg-card p-8">
      <p className="text-label text-ink-tertiary">Not found</p>
      <h1 className="font-heading text-h2">{title}</h1>
      <p className="text-ink-secondary">{children}</p>
      <Link href={href} className={buttonClasses('secondary')}>
        {linkLabel}
      </Link>
    </section>
  );
}
