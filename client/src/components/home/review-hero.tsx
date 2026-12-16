'use client';

import Link from 'next/link';
import type { DashboardDto } from 'core';
import { buttonClasses } from '@/components/ui/button';
import { CardStack } from '@/components/ui/card-stack';
import { useReviewQueue } from '@/hooks/queries/use-review-queue';

// Figma "Review hero" on the Today screen: the navy panel with today's review, two buttons and a
// card stack showing the first card waiting.
//
// The counts come from the dashboard. The card on the stack comes from the review queue itself,
// which this also loads ahead of time: "Start review" then opens /review with the cards already
// in the cache, without a loading state.

// About 40 seconds a card: Figma's own example says 12 cards take about 8 minutes.
const SECONDS_PER_CARD = 40;

export function ReviewHero({ dashboard }: { dashboard: DashboardDto }) {
  const queue = useReviewQueue();
  const { due, new: fresh, extra } = dashboard.review;
  const total = due + fresh + extra;
  const first = queue.data?.cards[0];
  const preview = first
    ? { topicName: first.topicName, label: `Card 1 of ${queue.data!.cards.length}`, front: first.front, page: first.sourcePage }
    : null;

  return (
    <section className="flex items-center gap-6 overflow-hidden rounded-xl bg-ink px-6 py-9 sm:py-11 sm:pr-10 sm:pl-12">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-[14px]">
        {total > 0 ? <ReviewWaiting total={total} extra={extra} dashboard={dashboard} /> : <NothingWaiting dashboard={dashboard} />}
        <div className="flex flex-wrap gap-3 pt-[10px]">
          {total > 0 && (
            <Link href="/review" className={buttonClasses('inverse')}>
              Start review
            </Link>
          )}
          <Link href="/quizzes" className={buttonClasses(total > 0 ? 'inverse-outline' : 'inverse')}>
            Take a quiz
          </Link>
        </div>
      </div>
      {/* The picture needs 440px; hide it where it would squeeze the text. */}
      {total > 0 && (
        <div className="hidden xl:block">
          <CardStack preview={preview} />
        </div>
      )}
    </section>
  );
}

function ReviewWaiting({ total, extra, dashboard }: { total: number; extra: number; dashboard: DashboardDto }) {
  const minutes = Math.max(1, Math.round((total * SECONDS_PER_CARD) / 60));
  // Extra cards only ever come from weak topics (FR-21), so naming them is exact, not a guess.
  const weakest = dashboard.topics.filter((t) => t.weak).sort((a, b) => a.mastery - b.mastery);
  const names = weakest.slice(0, 2).map((t) => t.name);
  return (
    <>
      <h2 className="font-heading text-display text-white">
        {total} {total === 1 ? 'card' : 'cards'} to review today
      </h2>
      <p className="max-w-[460px] text-body-lg text-white/78">
        About {minutes} {minutes === 1 ? 'minute' : 'minutes'}.
        {extra > 0 && names.length > 0 && (
          <>
            {' '}
            {extra} of them {extra === 1 ? 'is extra practice' : 'are extra practice'} for {names.join(' and ')},{' '}
            {names.length === 1 ? 'the topic you are finding hardest' : 'the topics you are finding hardest'} right now.
          </>
        )}
      </p>
    </>
  );
}

function NothingWaiting({ dashboard }: { dashboard: DashboardDto }) {
  const reviewedToday = dashboard.activity.at(-1)?.reviews ?? 0;
  return reviewedToday > 0 ? (
    <>
      <h2 className="font-heading text-display text-white">All done for today</h2>
      <p className="max-w-[460px] text-body-lg text-white/78">
        You reviewed {reviewedToday} {reviewedToday === 1 ? 'card' : 'cards'} today. Each one comes back on the day you are about to forget it.
      </p>
    </>
  ) : (
    <>
      <h2 className="font-heading text-display text-white">Nothing to review today</h2>
      <p className="max-w-[460px] text-body-lg text-white/78">
        Cards come back on the day they are due. New cards join from topics that have cards: open a topic on the Documents page and make some.
      </p>
    </>
  );
}
