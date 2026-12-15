'use client';

import { useState } from 'react';
import type { CardDto } from 'core';
import { Button } from '@/components/ui/button';
import { Citation } from '@/components/ui/citation';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { MaskIcon } from '@/components/ui/mask-icon';
import { useDeleteCard } from '@/hooks/mutations/use-delete-card';
import { useReportCard } from '@/hooks/mutations/use-report-card';
import { getErrorMessage } from '@/services/api';
import type { CardFormTarget } from './card-form-dialog';

// A topic's cards, both sides visible, for checking and fixing them (FR-16). Studying them one at a
// time is the study page. No Figma frame for this list; it uses the theme's card, tag and button.
type CardListProps = {
  topicId: string;
  cards: CardDto[];
  onEdit: (target: CardFormTarget) => void;
  onShowSource: (chunkId: string) => void;
};

export function CardList({ topicId, cards, onEdit, onShowSource }: CardListProps) {
  const [deleting, setDeleting] = useState<CardDto | null>(null);
  return (
    <>
      <ol className="flex flex-col gap-3">
        {cards.map((card, i) => (
          <li key={card.id}>
            <CardRow topicId={topicId} card={card} number={i + 1} onEdit={onEdit} onShowSource={onShowSource} onDelete={setDeleting} />
          </li>
        ))}
      </ol>
      <DeleteCardDialog topicId={topicId} card={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}

type CardRowProps = Omit<CardListProps, 'cards'> & { card: CardDto; number: number; onDelete: (card: CardDto) => void };

function CardRow({ topicId, card, number, onEdit, onShowSource, onDelete }: CardRowProps) {
  const report = useReportCard(topicId);
  return (
    <article
      aria-label={`Card ${number}`}
      className={`flex flex-col gap-3 rounded-lg border bg-card p-5 ${card.reported ? 'border-mark-amber/50' : 'border-line'}`}
    >
      <div className="flex flex-col gap-1">
        <p className="text-body font-semibold">{card.front}</p>
        <p className="text-body-sm text-ink-secondary">{card.back}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* The yellow tag only where the card came from the notes; a student's own card has no excerpt. */}
        {card.chunkId && card.sourcePage !== null && <Citation page={card.sourcePage} onClick={() => onShowSource(card.chunkId!)} />}
        {card.createdBy === 'user' && <span className="text-caption text-ink-tertiary">Your card</span>}
        {card.reported && (
          <span className="rounded-full bg-marker-soft px-2 py-0.5 text-caption text-mark-amber">Reported as wrong</span>
        )}
        <span className="flex-1" />
        <button type="button" onClick={() => onEdit({ kind: 'edit', card })} className={ACTION}>
          <MaskIcon src="/icons/edit.svg" className="size-4" />
          Edit
        </button>
        {!card.reported && (
          <button type="button" onClick={() => report.mutate(card.id)} disabled={report.isPending} className={ACTION}>
            <MaskIcon src="/icons/flag.svg" className="size-4" />
            Report wrong card
          </button>
        )}
        <button type="button" onClick={() => onDelete(card)} className={`${ACTION} text-mark-red hover:bg-mark-red-soft`}>
          Delete
        </button>
      </div>
      {report.isError && <FormAlert>{getErrorMessage(report.error)}</FormAlert>}
    </article>
  );
}

const ACTION =
  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-label text-ink-secondary hover:bg-sunken focus-visible:outline-2 focus-visible:outline-pen disabled:opacity-60';

function DeleteCardDialog({ topicId, card, onClose }: { topicId: string; card: CardDto | null; onClose: () => void }) {
  const remove = useDeleteCard(topicId);
  return (
    <Dialog open={card !== null} onClose={onClose} title="Delete card?">
      {card && (
        <div className="flex flex-col gap-5">
          {remove.isError && <FormAlert>{getErrorMessage(remove.error)}</FormAlert>}
          <p className="text-body text-ink-secondary">
            <strong className="font-semibold text-ink">{card.front}</strong> will be deleted. This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(card.id, { onSuccess: onClose })}>
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
