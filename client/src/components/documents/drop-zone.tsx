'use client';

import Image from 'next/image';
import { useState, type DragEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useUploadDocument } from '@/hooks/mutations/use-upload-document';
import { UPLOAD_ACCEPT, checkUpload } from '@/lib/check-upload';
import { getErrorMessage } from '@/services/api';
import { PasteNotesDialog } from './paste-notes-dialog';

// The hidden file input's id, so the header's "Upload notes" button can open the same picker.
export const FILE_INPUT_ID = 'document-file-input';

// One file the student picked: being uploaded, or refused (with the reason).
// This is UI state (what is happening on this screen), not API data, so useState is right here.
// Uploaded documents are API data: they come back through the documents query.
type UploadItem = { key: string; name: string } & ({ state: 'uploading' } | { state: 'failed'; message: string });

// Figma "Drop zone": drag files onto it, or choose them, or paste notes instead (FR-3).
export function DropZone() {
  const upload = useUploadDocument();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);

  // Replace one item, or remove it (next = null).
  const update = (key: string, next: UploadItem | null) =>
    setItems((prev) => (next ? prev.map((i) => (i.key === key ? next : i)) : prev.filter((i) => i.key !== key)));

  // One request per file, one after another (simpler on the server than all at once).
  async function handleFiles(files: File[]) {
    for (const file of files) {
      const key = crypto.randomUUID();
      const problem = checkUpload(file);
      if (problem) {
        setItems((prev) => [...prev, { key, name: file.name, state: 'failed', message: problem }]);
        continue;
      }
      setItems((prev) => [...prev, { key, name: file.name, state: 'uploading' }]);
      try {
        await upload.mutateAsync(file);
        update(key, null); // done: it now shows in the table
      } catch (err) {
        update(key, { key, name: file.name, state: 'failed', message: getErrorMessage(err) });
      }
    }
  }

  // Drag and drop. preventDefault() on dragover is what makes an element a drop target; without
  // it the browser opens the dropped file instead.
  const onDragOver = (e: DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };
  const onDragLeave = (e: DragEvent) => {
    // dragleave also fires when moving onto a child element; only reset when leaving the zone.
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handleFiles(Array.from(e.dataTransfer.files));
  };

  return (
    // Dragging is mouse-only by nature; the keyboard way to do the same is "Choose files".
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      aria-label="Upload notes"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`flex flex-col items-center gap-3 rounded-lg border-[1.5px] border-dashed px-8 pt-9 pb-8 text-center transition-colors ${
        dragging ? 'border-pen bg-pen-soft' : 'border-line-strong bg-card'
      }`}
    >
      <div className="flex size-[52px] items-center justify-center rounded-full bg-pen-soft">
        <Image src="/icons/upload.svg" alt="" width={24} height={24} />
      </div>
      <h2 className="font-heading text-h3">Drop PDFs, Word files or text files here</h2>
      <p className="text-body-sm text-ink-secondary">
        Up to 20 MB each. Pages need selectable text; scanned PDFs aren&apos;t supported yet.
      </p>

      {/* The real file input is hidden (it is hard to style); our buttons click it. `multiple`
          allows several files; `accept` filters the picker to our types. */}
      <input
        id={FILE_INPUT_ID}
        type="file"
        multiple
        accept={UPLOAD_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ''; // so choosing the same file again fires onChange again
          void handleFiles(files);
        }}
      />
      <div className="flex flex-wrap justify-center gap-2 pt-[6px]">
        <Button variant="secondary" onClick={() => document.getElementById(FILE_INPUT_ID)?.click()}>
          Choose files
        </Button>
        <Button variant="ghost" onClick={() => setPasteOpen(true)}>
          <Image src="/icons/edit.svg" alt="" width={18} height={18} />
          Paste notes instead
        </Button>
      </div>

      {/* aria-live: screen readers announce changes here ("Uploading…", an error) as they happen. */}
      <ul aria-live="polite" className="flex w-full max-w-[560px] flex-col gap-2 text-left empty:hidden">
        {items.map((item) => (
          <li
            key={item.key}
            className={`flex items-start gap-3 rounded-md px-4 py-3 text-body-sm ${
              item.state === 'failed' ? 'bg-mark-red-soft' : 'bg-sunken'
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{item.name}</p>
              <p className={item.state === 'failed' ? 'text-mark-red' : 'text-ink-secondary'}>
                {item.state === 'failed' ? item.message : 'Uploading…'}
              </p>
            </div>
            {item.state === 'failed' && (
              <button
                type="button"
                onClick={() => update(item.key, null)}
                className="rounded-md px-2 py-1 text-label text-ink-secondary hover:bg-card"
              >
                Dismiss
              </button>
            )}
          </li>
        ))}
      </ul>

      <PasteNotesDialog open={pasteOpen} onClose={() => setPasteOpen(false)} />
    </section>
  );
}
