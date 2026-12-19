'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReviewButton, ReviewCardDto, ReviewReason, ReviewResultDto } from 'core';
import { SourceDialog } from '@/components/shared/source-dialog';
import { CardFormDialog, type CardFormTarget } from '@/components/topics/card-form-dialog';
import { Flashcard, QueuedCard } from '@/components/topics/flashcard';
import { Button, buttonClasses } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useReportCard } from '@/hooks/mutations/use-report-card';
import { useSubmitReview } from '@/hooks/mutations/use-submit-review';
import { useReviewQueue } from '@/hooks/queries/use-review-queue';
import { getErrorMessage } from '@/services/api';
import { GRADE_BUTTONS, GradeButtons } from './grade-buttons';
import { LoadError } from '@/components/shared/load-error';

// /review: today's spaced review (FR-19). Layout from the Figma "Review session" screen: progress
// on top, the card on a stack, the four grade buttons below, a key hint at the bottom.
//
// A session ("round") works from the deck it started with: grading a card must not reshuffle what
// is ahead. When a round ends, the queue is read again: answering cards can make a topic weak,
// which adds extra cards for it, and those are offered as another round.
export function ReviewSession() {
  const queue = useReviewQueue();
  const [round, setRound] = useState(0);
  // Only the first read decides between loading, error and the session: later reads (when a round
  // ends, or when the window gets focus again) must not swap a running session for something else.
  if (!queue.data) {
    if (queue.isError) return <LoadError error={queue.error} onRetry={queue.refetch} what="today's cards" />;
    return <div className="mx-auto h-[440px] w-full max-w-[760px] animate-pulse rounded-[14px] bg-sunken" aria-label="Loading today's cards" />;
  }
  // key = round: a new round is a fresh component, so all of its state starts over.
  return <Round key={round} initial={queue.data.cards} onNextRound={() => setRound((r) => r + 1)} />;
}

type Graded = { card: ReviewCardDto; button: ReviewButton; result: ReviewResultDto };

function Round({ initial, onNextRound }: { initial: ReviewCardDto[]; onNextRound: () => void }) {
  const [deck] = useState(initial);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [graded, setGraded] = useState<Graded[]>([]);
  const [reportedCount, setReportedCount] = useState(0);
  const [edits, setEdits] = useState<Record<string, { front: string; back: string }>>({}); // card id -> saved text
  const [form, setForm] = useState<CardFormTarget>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);

  const current = deck[index];
  // The card with any edit saved during the round, so the edit shows at once. useMemo keeps the same
  // object between renders, so grade() and the key listener are not rebuilt on every render.
  const card = useMemo(() => current && { ...current, ...edits[current.id] }, [current, edits]);
  const done = !card;
  const submit = useSubmitReview();
  const report = useReportCard(card?.topicId ?? '');
  const busy = submit.isPending || report.isPending;

  const next = useCallback(() => {
    setIndex((i) => i + 1);
    setFlipped(false);
  }, []);

  const grade = useCallback(
    (button: ReviewButton) => {
      if (!card || !flipped || busy) return;
      submit.mutate(
        { cardId: card.id, button },
        {
          onSuccess: (result) => {
            setGraded((g) => [...g, { card, button, result }]);
            next();
          },
        },
      );
    },
    [busy, card, flipped, next, submit],
  );

  // A wrong card is reported instead of graded: it leaves the queue (and this round) until fixed.
  const reportCard = () => {
    if (!card || busy) return;
    report.mutate(card.id, {
      onSuccess: () => {
        setReportedCount((n) => n + 1);
        next();
      },
    });
  };

  // Keys, as on the Figma hint: Space turns the card, 1 to 4 grade it. Not while a dialog is open
  // or while typing. Space is left alone on a focused button or link (it already presses it).
  const dialogOpen = form !== null || sourceId !== null;
  useEffect(() => {
    if (dialogOpen || done) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest('input, textarea, select')) return;
      if (e.key === ' ') {
        if (target?.closest('button, a')) return;
        e.preventDefault(); // Space would otherwise scroll the page
        setFlipped(true);
        return;
      }
      const button = GRADE_BUTTONS.find((g) => g.key === e.key)?.button;
      if (button) grade(button);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialogOpen, done, grade]);

  if (deck.length === 0) return <NothingDue />; // judged by the deck this round started with
  if (done) return <RoundDone graded={graded} reportedCount={reportedCount} onNextRound={onNextRound} />;

  const error = submit.error ?? report.error;
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 sm:gap-8">
      {/* Figma "Top bar": progress in the middle, the card's topic and why it is here on the right. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="text-caption text-ink-secondary">
            Card {index + 1} of {deck.length}
          </p>
          <progress
            aria-label="Cards reviewed"
            max={deck.length}
            value={index}
            className="h-1.5 w-[200px] appearance-none overflow-hidden rounded-full bg-sunken sm:w-[280px] [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-pen [&::-webkit-progress-bar]:bg-sunken [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-pen"
          />
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <ReasonTag reason={card.reason} />
          <Link href={`/topics/${card.topicId}`} className="truncate text-label text-ink-secondary hover:text-pen hover:underline">
            {card.topicName}
          </Link>
        </div>
      </div>

      <div className="relative">
        {index + 1 < deck.length && <QueuedCard className="rotate-3 opacity-70" />}
        {index + 2 < deck.length && <QueuedCard className="-rotate-[1.8deg]" />}
        <div className="relative">
          <Flashcard
            key={card.id} // a new card starts on its question side, with no flip animation
            card={{ ...card, reported: false }} // reported cards are never in the queue
            topicName={card.topicName}
            documentTitle={card.documentTitle}
            flipped={flipped}
            onFlip={() => setFlipped(true)}
            onEdit={() => setForm({ kind: 'edit', card: { ...card, reported: false } })}
            onReport={reportCard}
            onShowSource={setSourceId}
            reporting={report.isPending}
          />
        </div>
      </div>

      {error && <FormAlert>{getErrorMessage(error)}</FormAlert>}

      <GradeButtons onGrade={grade} disabled={!flipped || busy} />
      <p className="hidden text-center text-caption text-ink-tertiary sm:block">Space shows the answer. Keys 1 to 4 grade it.</p>

      <CardFormDialog
        topicId={card.topicId}
        target={form}
        onClose={() => setForm(null)}
        onSaved={(saved) => setEdits((e) => ({ ...e, [saved.id]: { front: saved.front, back: saved.back } }))}
      />
      <SourceDialog chunkId={sourceId} onClose={() => setSourceId(null)} />
    </div>
  );
}

const REASONS: Record<ReviewReason, { label: string; title: string; className: string }> = {
  due: { label: 'Due', title: 'Due today: planned from your last answer', className: 'bg-pen-soft text-pen' },
  new: { label: 'New', title: 'A card you have not reviewed yet', className: 'bg-mark-green-soft text-mark-green' },
  extra: { label: 'Extra practice', title: 'Extra card: this topic is weak', className: 'bg-mark-red-soft text-mark-red' },
};

function ReasonTag({ reason }: { reason: ReviewReason }) {
  const r = REASONS[reason];
  return (
    <span title={r.title} className={`shrink-0 rounded-full px-2.5 py-0.5 text-caption font-semibold ${r.className}`}>
      {r.label}
    </span>
  );
}

// How the round went: answers per button, each topic's mastery after it, and the weak topics, for
// which the server makes a practice quiz in the background, at most one a day (FR-21). Then the
// queue is read again.
function RoundDone({ graded, reportedCount, onNextRound }: { graded: Graded[]; reportedCount: number; onNextRound: () => void }) {
  // Mounting this reads the queue again: each grade marked it as old, so useQuery fetches it now.
  const queue = useReviewQueue();
  const more = queue.isFetching ? null : (queue.data?.cards.length ?? 0);

  // Each topic's last result is its mastery after the round.
  const topics = [...new Map(graded.map((g) => [g.result.topic.topicId, { name: g.card.topicName, ...g.result.topic }])).values()];
  const weak = topics.filter((t) => t.weak);
  const counts = GRADE_BUTTONS.map((b) => ({ ...b, count: graded.filter((g) => g.button === b.button).length }));

  return (
    <section className="mx-auto flex w-full max-w-[760px] flex-col items-center gap-6 rounded-[14px] bg-card px-6 py-12 text-center shadow-[0_18px_44px_#1a1f3b1a,0_2px_4px_#1a1f3b0f] sm:px-12">
      <div className="flex flex-col gap-2">
        <h2 className="font-heading text-h2">
          {graded.length === 0 ? 'No cards graded' : `${graded.length} ${graded.length === 1 ? 'card' : 'cards'} reviewed`}
        </h2>
        {reportedCount > 0 && (
          <p className="text-body-sm text-ink-secondary">
            {reportedCount} reported as wrong: {reportedCount === 1 ? 'it stays' : 'they stay'} out of review until fixed on the topic page.
          </p>
        )}
      </div>

      {graded.length > 0 && (
        <ul className="grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4">
          {counts.map((c) => (
            <li key={c.button} className={`flex flex-col rounded-md px-4 py-3 ${c.tint}`}>
              <span className={`font-heading text-h2 ${c.text}`}>{c.count}</span>
              <span className="text-caption text-ink-secondary">{c.label}</span>
            </li>
          ))}
        </ul>
      )}

      {topics.length > 0 && (
        <div className="flex w-full flex-col gap-2 text-left">
          <h3 className="text-label text-ink-secondary">Topic mastery</h3>
          <ul className="flex flex-col gap-2">
            {topics.map((t) => (
              <li key={t.topicId} className="flex items-center gap-3">
                <Link href={`/topics/${t.topicId}`} className="min-w-0 flex-1 truncate text-body-sm text-ink hover:text-pen hover:underline">
                  {t.name}
                </Link>
                <MasteryBar mastery={t.mastery} weak={t.weak} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {weak.length > 0 && (
        <p className="max-w-[520px] text-body-sm text-ink-secondary">
          {weak.map((t) => t.name).join(', ')} {weak.length === 1 ? 'needs' : 'need'} more practice. Weak topics get a short practice quiz
          from your notes, at most one a day each: look for it on the Quizzes page.
        </p>
      )}

      <div className="flex flex-wrap justify-center gap-2" aria-live="polite">
        {weak.length > 0 && (
          <Link href="/quizzes" className={buttonClasses('secondary')}>
            Go to Quizzes
          </Link>
        )}
        {more === null ? (
          <p className="px-3 py-[11px] text-label text-ink-tertiary">Checking for more cards...</p>
        ) : more > 0 ? (
          <Button onClick={onNextRound}>
            Review {more} more {more === 1 ? 'card' : 'cards'}
          </Button>
        ) : (
          <Link href="/" className={buttonClasses('primary')}>
            Done for today
          </Link>
        )}
      </div>
    </section>
  );
}

// Mastery as a short bar and a percentage. Weak topics are red, like the Forgot button.
function MasteryBar({ mastery, weak }: { mastery: number; weak: boolean }) {
  const percent = Math.round(mastery * 100);
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span aria-hidden className="h-1.5 w-24 overflow-hidden rounded-full bg-sunken">
        <span className={`block h-full rounded-full ${weak ? 'bg-mark-red' : 'bg-pen'}`} style={{ width: `${percent}%` }} />
      </span>
      <span className={`w-20 text-right text-caption ${weak ? 'text-mark-red' : 'text-ink-secondary'}`}>
        {percent}%{weak ? ', weak' : ''}
      </span>
    </span>
  );
}

function NothingDue() {
  return (
    <section className="mx-auto flex w-full max-w-[760px] flex-col items-center gap-4 rounded-[14px] bg-card px-6 py-16 text-center shadow-[0_18px_44px_#1a1f3b1a,0_2px_4px_#1a1f3b0f]">
      <h2 className="font-heading text-h2">Nothing to review right now</h2>
      <p className="max-w-[460px] text-body text-ink-secondary">
        Cards come back on the day they are due. New cards join from topics that have cards: open a document&apos;s topics and make some.
      </p>
      <Link href="/documents" className={buttonClasses('secondary')}>
        Go to Documents
      </Link>
    </section>
  );
}
