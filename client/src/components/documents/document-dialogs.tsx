'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { renameDocumentSchema, type DocumentDto } from 'core';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { useDeleteDocument } from '@/hooks/mutations/use-delete-document';
import { useRenameDocument } from '@/hooks/mutations/use-rename-document';
import { getErrorMessage } from '@/services/api';

// The two dialogs behind a row's "..." menu (FR-7). `doc` = which document; null = closed.

export function RenameDialog({ doc, onClose }: { doc: DocumentDto | null; onClose: () => void }) {
  return (
    <Dialog open={!!doc} onClose={onClose} title="Rename document">
      {doc && <RenameForm doc={doc} onDone={onClose} />}
    </Dialog>
  );
}

function RenameForm({ doc, onDone }: { doc: DocumentDto; onDone: () => void }) {
  const rename = useRenameDocument();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(renameDocumentSchema), defaultValues: { title: doc.title } });

  return (
    <form
      method="post"
      noValidate
      onSubmit={handleSubmit((values) => rename.mutate({ id: doc.id, ...values }, { onSuccess: onDone }))}
      className="flex flex-col gap-5"
    >
      {rename.isError && <FormAlert>{getErrorMessage(rename.error)}</FormAlert>}
      {/* No autoFocus needed: showModal() focuses the first field of the dialog itself. */}
      <TextField label="Name" error={errors.title?.message} {...register('title')} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={rename.isPending}>
          {rename.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  );
}

export function DeleteDialog({ doc, onClose }: { doc: DocumentDto | null; onClose: () => void }) {
  const remove = useDeleteDocument();
  return (
    <Dialog open={!!doc} onClose={onClose} title="Delete document?">
      {doc && (
        <div className="flex flex-col gap-5">
          {remove.isError && <FormAlert>{getErrorMessage(remove.error)}</FormAlert>}
          <p className="text-ink-secondary">
            <strong className="font-semibold text-ink">{doc.title}</strong> and everything made from it (topics, cards,
            quiz questions) will be deleted. This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(doc.id, { onSuccess: onClose })}
            >
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
