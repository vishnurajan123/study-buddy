import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { TodayView } from '@/components/home/today-view';
import { UserGreeting } from '@/components/home/user-greeting';
import { PageContainer } from '@/components/layout/page-container';
import { buttonClasses } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Today' };

// Today (/), the dashboard (Phase 6, FR-22). Layout from the Figma "01 Today" screen: greeting
// header with "Upload notes" on the right, then TodayView (review hero, topic mastery, streak,
// last quiz, documents). TodayView reads in the browser: "today" depends on the student's time zone.
export default function TodayPage() {
  return (
    <PageContainer>
      <header className="flex flex-wrap items-start justify-between gap-6">
        <UserGreeting />
        <Link href="/documents" className={buttonClasses('secondary')}>
          {/* Figma's drop-zone upload icon (blue), darkened to near-ink for this white button. */}
          <Image src="/icons/upload.svg" alt="" width={18} height={18} className="brightness-0" />
          Upload notes
        </Link>
      </header>
      <TodayView />
    </PageContainer>
  );
}
