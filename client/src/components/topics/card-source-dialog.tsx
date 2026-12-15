'use client';

import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { useChunk } from '@/hooks/queries/use-chunk';
import { getErrorMessage } from '@/services/api';
import { toParagraphs } from '@/lib/to-paragraphs';

// The excerpt a card was made from, opened from its p.N tag (FR-10, like the chat's source panel).
// A dialog rather than a side panel: a card is small, and the text is the only thing to look at.
// chunkId null = closed.
export function CardSourceDialog({ chunkId, onClose }: { chunkId: string | null; onClose: () => void }) {
  const chunk = useChunk(chunkId);
  const title = chunk.data
    ? `${chunk.data.documentTitle}, ${chunk.data.pageStart === chunk.data.pageEnd ? `page ${chunk.data.pageStart}` : `pages ${chunk.data.pageStart}-${chunk.data.pageEnd}`}`
    : 'Source';
  return (
    <Dialog open={chunkId !== null} onClose={onClose} title={title}>
      {chunk.isPending ? (
        <p className="text-body-sm text-ink-secondary">Loading the text…</p>
      ) : chunk.isError ? (
        <FormAlert>{getErrorMessage(chunk.error)}</FormAlert>
      ) : (
        // font-notes: text quoted from the student's notes is set in the serif "notes" face.
        <div className="flex max-h-[60vh] flex-col gap-3.5 overflow-y-auto font-notes text-notes text-ink">
          {toParagraphs(chunk.data.text).map((paragraph, i) => (
            <p key={i}>{paragraph}</p>
          ))}
        </div>
      )}
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </Dialog>
  );
}
