'use client';

import Link from 'next/link';
import type { DocumentDto, TopicDto } from 'core';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { useDocument } from '@/hooks/queries/use-document';
import { getErrorMessage } from '@/services/api';

// The topics a document was grouped into (FR-8), opened from the Topics column of the table.
// Topics are what flashcards, quizzes and mastery are organised by: each name opens the topic's
// page with its cards (Phase 5).
export function TopicsDialog({ doc, onClose }: { doc: DocumentDto | null; onClose: () => void }) {
  return (
    <Dialog open={!!doc} onClose={onClose} title={doc ? `Topics in ${doc.title}` : 'Topics'}>
      {doc && <TopicList id={doc.id} />}
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </Dialog>
  );
}

function TopicList({ id }: { id: string }) {
  const document = useDocument(id);
  if (document.isPending) return <p className="text-body-sm text-ink-secondary">Loading topics…</p>;
  if (document.isError) return <FormAlert>{getErrorMessage(document.error)}</FormAlert>;
  return (
    <ol className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
      {document.data.topics.map((topic) => (
        <li key={topic.id}>
          <Link href={`/topics/${topic.id}`} className="text-body font-semibold text-pen underline-offset-2 hover:underline">
            {topic.name}
          </Link>
          <p className="text-body-sm text-ink-secondary">{topic.summary}</p>
          <p className="text-caption text-ink-tertiary">{topicMeta(topic)}</p>
        </li>
      ))}
    </ol>
  );
}

// "Pages 3-7 · 4 excerpts · 6 cards" (or "making cards…", "no cards yet")
function topicMeta(topic: TopicDto): string {
  const pages = topic.pageStart === topic.pageEnd ? `Page ${topic.pageStart}` : `Pages ${topic.pageStart}-${topic.pageEnd}`;
  const cards =
    topic.cardsStatus === 'generating'
      ? 'making cards…'
      : topic.cardCount > 0
        ? `${topic.cardCount} ${topic.cardCount === 1 ? 'card' : 'cards'}`
        : 'no cards yet';
  return `${pages} · ${topic.chunkCount} ${topic.chunkCount === 1 ? 'excerpt' : 'excerpts'} · ${cards}`;
}
