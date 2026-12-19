import type { Metadata } from 'next';
import Link from 'next/link';
import { NotFoundPanel } from '@/components/shared/not-found-panel';
import { Logo } from '@/components/ui/logo';

export const metadata: Metadata = { title: 'Page not found' };

// A URL that matches no page (/nope, /topics/1/oops). Next renders this inside the root layout
// only, so it has no sidebar: a mistyped link should not look like a broken app page.
// (proxy.ts sends logged-out visitors to /login before they get here.)
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col gap-10 px-6 py-6 lg:px-10">
      <Link href="/" aria-label="Study Buddy, go to Today" className="self-start">
        <Logo />
      </Link>
      <main className="flex flex-1 items-start justify-center pt-10 lg:pt-20">
        <NotFoundPanel title="This page does not exist">The link may be mistyped, or the page has moved.</NotFoundPanel>
      </main>
    </div>
  );
}
