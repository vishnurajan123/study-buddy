import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { CardStack } from '@/components/ui/card-stack';

// Empty version of the Figma "Review hero": same navy panel, Display heading, white button and
// card stack, but it points the student at uploading notes instead of starting a review.
export function TodayEmpty() {
  return (
    <section className="flex items-center gap-6 overflow-hidden rounded-xl bg-ink py-11 pr-10 pl-12">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-[14px]">
        <h2 className="font-heading text-display text-white">No cards to review yet</h2>
        <p className="max-w-[460px] text-body-lg text-white/78">
          Upload your lecture notes or PDFs. Study Buddy turns them into flashcards and quizzes, and the cards due each
          day show up here.
        </p>
        <div className="pt-[10px]">
          <Link href="/documents" className={buttonClasses('inverse')}>
            Upload your first notes
          </Link>
        </div>
      </div>
      {/* The picture needs 440px; hide it where it would squeeze the text. */}
      <div className="hidden xl:block">
        <CardStack />
      </div>
    </section>
  );
}
