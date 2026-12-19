'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { TopicDetailDto } from 'core';
import { Button, buttonClasses } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useCreateQuiz } from '@/hooks/mutations/use-create-quiz';
import { useGenerateCards } from '@/hooks/mutations/use-generate-cards';
import { useCards } from '@/hooks/queries/use-cards';
import { useTopic } from '@/hooks/queries/use-topic';
import { useQueryClient } from '@tanstack/react-query';
import { CARDS_QUERY_KEY } from '@/hooks/queries/use-cards';
import { getErrorMessage } from '@/services/api';
import { CardFormDialog, type CardFormTarget } from './card-form-dialog';
import { CardList } from './card-list';
import { SourceDialog } from '@/components/shared/source-dialog';
import { LoadError } from '@/components/shared/load-error';

// /topics/[id]: one topic and its flashcards (FR-15, FR-16). The cards are made on demand: the
// student clicks "Make cards", a background job writes them, and this page polls the topic until
// its cardsStatus moves from 'generating' to 'ready' or 'failed'.
export function TopicView({ topicId }: { topicId: string }) {
  const topic = useTopic(topicId);
  const cards = useCards(topicId);
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CardFormTarget>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const quiz = useCreateQuiz(); // "Quiz me": a quiz on this topic alone, then straight to it

  // The job finished while we watched: the cards list was fetched before it existed, so fetch again.
  const status = topic.data?.cardsStatus;
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current === 'generating' && status !== 'generating') {
      void queryClient.invalidateQueries({ queryKey: [...CARDS_QUERY_KEY, topicId] });
    }
    previous.current = status;
  }, [status, topicId, queryClient]);

  if (topic.isPending) return <div className="h-40 animate-pulse rounded-lg bg-sunken" aria-label="Loading the topic" />;
  if (topic.isError) return <LoadError error={topic.error} onRetry={topic.refetch} what="the topic" notFound={{ title: 'This topic does not exist', text: 'It may have been deleted with its document, or the link is wrong.', href: '/documents', linkLabel: 'Go to Documents' }} />;

  const list = cards.data ?? [];
  const studyable = list.filter((c) => !c.reported).length;
  // The server allows making cards while the topic has no AI cards and no job is running.
  const canGenerate = status !== 'generating' && !list.some((c) => c.createdBy === 'ai');

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <Link href="/documents" className="w-fit text-label text-pen hover:underline">
            ← Documents
          </Link>
          <h1 className="font-heading text-h1">{topic.data.name}</h1>
          <p className="text-ink-secondary">{topic.data.summary}</p>
          <p className="text-caption text-ink-tertiary">{topicMeta(topic.data)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => quiz.mutate([topicId])} disabled={quiz.isPending}>
            {quiz.isPending ? 'Making a quiz…' : 'Quiz me'}
          </Button>
          {list.length > 0 && (
            <Button variant="secondary" onClick={() => setForm({ kind: 'add' })}>
              Add a card
            </Button>
          )}
          {studyable > 0 && (
            <Link href={`/topics/${topicId}/study`} className={buttonClasses('primary')}>
              Study {studyable} {studyable === 1 ? 'card' : 'cards'}
            </Link>
          )}
        </div>
      </header>

      {status === 'generating' ? (
        <Generating excerpts={topic.data.chunkCount} />
      ) : (
        canGenerate && <MakeCards topicId={topicId} topic={topic.data} failed={status === 'failed'} primary={studyable === 0} onAdd={() => setForm({ kind: 'add' })} />
      )}

      {quiz.isError && <FormAlert>{getErrorMessage(quiz.error)}</FormAlert>}
      {cards.isError && <LoadError error={cards.error} onRetry={cards.refetch} what="the cards" />}
      {list.length > 0 && <CardList topicId={topicId} cards={list} onEdit={setForm} onShowSource={setSourceId} />}

      <CardFormDialog topicId={topicId} target={form} onClose={() => setForm(null)} />
      <SourceDialog chunkId={sourceId} onClose={() => setSourceId(null)} />
    </>
  );
}

// "From Biology.pdf · Pages 3-7 · 4 excerpts · 6 cards"
function topicMeta(topic: TopicDetailDto): string {
  const pages = topic.pageStart === topic.pageEnd ? `Page ${topic.pageStart}` : `Pages ${topic.pageStart}-${topic.pageEnd}`;
  const excerpts = `${topic.chunkCount} ${topic.chunkCount === 1 ? 'excerpt' : 'excerpts'}`;
  return `From ${topic.documentTitle} · ${pages} · ${excerpts} · ${topic.cardCount} ${topic.cardCount === 1 ? 'card' : 'cards'}`;
}

type MakeCardsProps = { topicId: string; topic: TopicDetailDto; failed: boolean; primary: boolean; onAdd: () => void };

// No AI cards yet: the first time, after a failed try, or after the student deleted them all.
function MakeCards({ topicId, topic, failed, primary, onAdd }: MakeCardsProps) {
  const generate = useGenerateCards(topicId);
  return (
    <section aria-labelledby="make-cards" className="flex flex-col items-start gap-4 rounded-lg border border-line bg-card p-6">
      <div className="flex flex-col gap-1">
        <h2 id="make-cards" className="font-heading text-h3">
          {failed ? 'The cards could not be made this time' : 'No cards yet'}
        </h2>
        <p className="max-w-[640px] text-body-sm text-ink-secondary">
          {failed
            ? 'The AI providers may be busy or out of their free quota. Try again in a minute.'
            : `Study Buddy reads the ${topic.chunkCount} ${topic.chunkCount === 1 ? 'excerpt' : 'excerpts'} of this topic and writes cards from them. Every card names the page its answer comes from, so you can check it.`}
        </p>
      </div>
      {generate.isError && <FormAlert>{getErrorMessage(generate.error)}</FormAlert>}
      <div className="flex flex-wrap gap-2">
        <Button variant={primary ? 'primary' : 'secondary'} onClick={() => generate.mutate()} disabled={generate.isPending}>
          {generate.isPending ? 'Starting…' : failed ? 'Try again' : 'Make cards'}
        </Button>
        {primary && (
          <Button variant="ghost" onClick={onAdd}>
            Write one yourself
          </Button>
        )}
      </div>
    </section>
  );
}

function Generating({ excerpts }: { excerpts: number }) {
  return (
    // <output> has the "status" role built in: a screen reader announces it when it appears.
    <output className="flex items-center gap-4 rounded-lg border border-line bg-card p-6">
      <span aria-hidden className="size-5 shrink-0 animate-spin rounded-full border-2 border-pen-soft border-t-pen motion-reduce:animate-none" />
      <div>
        <p className="text-body font-semibold">Making cards…</p>
        <p className="text-body-sm text-ink-secondary">
          Reading {excerpts} {excerpts === 1 ? 'excerpt' : 'excerpts'}. This usually takes under a minute; you can leave this page.
        </p>
      </div>
    </output>
  );
}
