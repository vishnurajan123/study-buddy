'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createCardSchema, type CardDto } from 'core';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { TextArea } from '@/components/ui/text-area';
import { useCreateCard } from '@/hooks/mutations/use-create-card';
import { useUpdateCard } from '@/hooks/mutations/use-update-card';
import { getErrorMessage } from '@/services/api';

// Add a card, or edit one (FR-16). The same two fields and the same rules as the API: the form
// validates with the core schema's two sides (trimmed, 1 to 300 and 1 to 1,000 characters), so a
// message here is the message the server would send.
const sidesSchema = createCardSchema.pick({ front: true, back: true });

export type CardFormTarget = { kind: 'add' } | { kind: 'edit'; card: CardDto } | null; // null = closed

export function CardFormDialog({ topicId, target, onClose }: { topicId: string; target: CardFormTarget; onClose: () => void }) {
  return (
    <Dialog open={target !== null} onClose={onClose} title={target?.kind === 'edit' ? 'Edit card' : 'Add a card'}>
      {target && <CardForm topicId={topicId} card={target.kind === 'edit' ? target.card : null} onDone={onClose} />}
    </Dialog>
  );
}

function CardForm({ topicId, card, onDone }: { topicId: string; card: CardDto | null; onDone: () => void }) {
  const create = useCreateCard(topicId);
  const update = useUpdateCard(topicId);
  const save = card ? update : create;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(sidesSchema), defaultValues: { front: card?.front ?? '', back: card?.back ?? '' } });

  return (
    <form
      method="post"
      noValidate
      onSubmit={handleSubmit((sides) =>
        card ? update.mutate({ id: card.id, ...sides }, { onSuccess: onDone }) : create.mutate(sides, { onSuccess: onDone }),
      )}
      className="flex flex-col gap-5"
    >
      {save.isError && <FormAlert>{getErrorMessage(save.error)}</FormAlert>}
      {card?.reported && (
        <p className="text-body-sm text-ink-secondary">You reported this card as wrong. Saving your fix clears the report.</p>
      )}
      <TextArea label="Question" rows={2} error={errors.front?.message} {...register('front')} />
      <TextArea label="Answer" rows={4} error={errors.back?.message} {...register('back')} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : card ? 'Save' : 'Add card'}
        </Button>
      </div>
    </form>
  );
}
