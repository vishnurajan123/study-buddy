'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { CardDto } from 'core';
import { Button, buttonClasses } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useReportCard } from '@/hooks/mutations/use-report-card';
import { useCards } from '@/hooks/queries/use-cards';
import { useTopic } from '@/hooks/queries/use-topic';
import { getErrorMessage } from '@/services/api';
import { CardFormDialog, type CardFormTarget } from './card-form-dialog';
import { SourceDialog } from '@/components/shared/source-dialog';
import { Flashcard, QueuedCard } from './flashcard';
import { LoadError } from '@/components/shared/load-error';

// /topics/[id]/study: go through a topic's cards one at a time, question first (FR-15). Layout from
// the Figma "Review session" screen: progress on top, the card on a stack, a key hint below.
// Grading how well you remembered (Forgot, Hard, Good, Easy) happens on /review, which plans when
// each card comes back; here you only turn cards and move between them, and nothing is recorded.
export function StudySession({ topicId }: { topicId: string }) {
  const topic = useTopic(topicId);
  const cards = useCards(topicId);
  if (topic.isPending || cards.isPending) return <div className="h-[440px] animate-pulse rounded-[14px] bg-sunken" aria-label="Loading the cards" />;
  if (topic.isError || cards.isError) {
    const retry = () => Promise.all([topic.refetch(), cards.refetch()]);
    return <LoadError error={topic.error ?? cards.error} onRetry={retry} what="the cards" notFound={{ title: 'This topic does not exist', text: 'It may have been deleted with its document, or the link is wrong.', href: '/documents', linkLabel: 'Go to Documents' }} />;
  }
  return <Session topicId={topicId} topicName={topic.data.name} documentTitle={topic.data.documentTitle} cards={cards.data} />;
}

type SessionProps = { topicId: string; topicName: string; documentTitle: string; cards: CardDto[] };

function Session({ topicId, topicName, documentTitle, cards }: SessionProps) {
  // The deck is fixed when the session starts: reported cards are left out, and reporting or
  // editing one during the session must not reshuffle what is ahead. The cards themselves are
  // read fresh from the cache, so an edit shows at once.
  const [deck] = useState(() => cards.filter((c) => !c.reported).map((c) => c.id));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [form, setForm] = useState<CardFormTarget>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const report = useReportCard(topicId);

  const live = deck.map((id) => cards.find((c) => c.id === id)).filter((c): c is CardDto => !!c); // a deleted card drops out
  const card = live[index];
  const done = index >= live.length;

  const go = useCallback((to: number) => {
    setIndex(Math.max(0, to));
    setFlipped(false);
  }, []);

  // Keys, as on the Figma hint: Space turns the card, the arrows move. Not while a dialog is open
  // or while typing, and not when the focus is on a button (Space already presses it).
  const dialogOpen = form !== null || sourceId !== null;
  useEffect(() => {
    if (dialogOpen || done) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('button, a, input, textarea')) return;
      if (e.key === ' ') {
        e.preventDefault(); // Space would otherwise scroll the page
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialogOpen, done, go, index]);

  if (live.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-body text-ink-secondary">There are no cards to study in this topic.</p>
        <Link href={`/topics/${topicId}`} className={buttonClasses('secondary')}>
          Back to the topic
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-8">
      {/* Figma "Top bar": back, progress, topic tag. */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href={`/topics/${topicId}`} className={buttonClasses('secondary')}>
          ← {topicName}
        </Link>
        <div className="flex flex-col items-center gap-2" aria-live="polite">
          <p className="text-caption text-ink-secondary">{done ? `All ${live.length} cards` : `Card ${index + 1} of ${live.length}`}</p>
          {/* The browser's own progress bar (screen readers know it), restyled: its track and fill are
              pseudo-elements, named differently in Chromium/Safari (::-webkit-progress-*) and Firefox. */}
          <progress
            aria-label="Cards studied"
            max={live.length}
            value={Math.min(index + (flipped ? 1 : 0), live.length)}
            className="h-1.5 w-[200px] appearance-none overflow-hidden rounded-full bg-sunken sm:w-[280px] [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-pen [&::-webkit-progress-bar]:bg-sunken [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-pen"
          />
        </div>
      </div>

      {done || !card ? (
        <section className="flex flex-col items-center gap-4 rounded-[14px] bg-card px-6 py-16 text-center shadow-[0_18px_44px_#1a1f3b1a,0_2px_4px_#1a1f3b0f]">
          <h2 className="font-heading text-h2">That was all {live.length} cards</h2>
          <p className="max-w-[440px] text-body text-ink-secondary">
            Going through them again tomorrow helps more than twice today. Review plans that for you: it brings each card back just before you would forget it.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={`/topics/${topicId}`} className={buttonClasses('secondary')}>
              Back to the topic
            </Link>
            <Button variant="secondary" onClick={() => go(0)}>
              Study again
            </Button>
            <Link href="/review" className={buttonClasses('primary')}>
              Go to Review
            </Link>
          </div>
        </section>
      ) : (
        <div className="relative">
          {/* Figma "Queued card" x2: the cards still ahead, peeking out behind this one. */}
          {index + 1 < live.length && <QueuedCard className="rotate-3 opacity-70" />}
          {index + 2 < live.length && <QueuedCard className="-rotate-[1.8deg]" />}
          <div className="relative">
            <Flashcard
              key={card.id} // a new card starts on its question side, with no flip animation
              card={card}
              topicName={topicName}
              documentTitle={documentTitle}
              flipped={flipped}
              onFlip={() => setFlipped(true)}
              onEdit={() => setForm({ kind: 'edit', card })}
              onReport={() => report.mutate(card.id)}
              onShowSource={setSourceId}
              reporting={report.isPending}
            />
          </div>
        </div>
      )}

      {report.isError && <FormAlert>{getErrorMessage(report.error)}</FormAlert>}

      {!done && (
        <div className="flex flex-col items-center gap-3">
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => go(index - 1)} disabled={index === 0}>
              Previous
            </Button>
            <Button variant={flipped ? 'primary' : 'secondary'} onClick={() => go(index + 1)}>
              {index + 1 === live.length ? 'Finish' : 'Next card'}
            </Button>
          </div>
          <p className="hidden text-caption text-ink-tertiary sm:block">Space turns the card. The arrow keys move between cards.</p>
        </div>
      )}

      <CardFormDialog topicId={topicId} target={form} onClose={() => setForm(null)} />
      <SourceDialog chunkId={sourceId} onClose={() => setSourceId(null)} />
    </div>
  );
}
