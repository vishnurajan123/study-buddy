import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { TodayEmpty } from '@/components/home/today-empty';
import { UserGreeting } from '@/components/home/user-greeting';
import { PageContainer } from '@/components/layout/page-container';
import { buttonClasses } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Today' };

// Today (/), the dashboard. Layout from the Figma "01 Today" screen: greeting header with
// "Upload notes" on the right, then the review hero. There is nothing to review until documents
// can be uploaded (Phase 3), so the hero shows an empty state instead of "12 cards due today".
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
      <TodayEmpty />
    </PageContainer>
  );
}
