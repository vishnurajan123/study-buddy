'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { pasteNotesSchema } from 'core';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { TextArea } from '@/components/ui/text-area';
import { TextField } from '@/components/ui/text-field';
import { usePasteNotes } from '@/hooks/mutations/use-paste-notes';
import { getErrorMessage } from '@/services/api';

// "Paste notes instead" (FR-3): a title and the text, saved as a document like an uploaded file.
export function PasteNotesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Paste notes">
      <PasteNotesForm onDone={onClose} />
    </Dialog>
  );
}

function PasteNotesForm({ onDone }: { onDone: () => void }) {
  const paste = usePasteNotes();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(pasteNotesSchema), defaultValues: { title: '', text: '' } });

  return (
    <form
      method="post"
      noValidate
      onSubmit={handleSubmit((values) => paste.mutate(values, { onSuccess: onDone }))}
      className="flex flex-col gap-5"
    >
      {paste.isError && <FormAlert>{getErrorMessage(paste.error)}</FormAlert>}
      <TextField label="Title" placeholder="Krebs cycle summary" error={errors.title?.message} {...register('title')} />
      <TextArea label="Notes" rows={10} placeholder="Paste or type your notes" error={errors.text?.message} {...register('text')} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={paste.isPending}>
          {paste.isPending ? 'Saving…' : 'Save notes'}
        </Button>
      </div>
    </form>
  );
}
