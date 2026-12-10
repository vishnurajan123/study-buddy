import type { Metadata } from 'next';
import Image from 'next/image';
import { DocumentTable } from '@/components/documents/document-table';
import { DropZone } from '@/components/documents/drop-zone';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Documents' };

// /documents, from the Figma "04 Documents" screen: header, drop zone, privacy note, table.
// Phase 2 builds the empty page; uploading and the document list arrive in Phase 3, so the
// upload buttons are disabled for now.
export default function DocumentsPage() {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-h1">Documents</h1>
          <p className="text-ink-secondary">Everything you ask, review and get quizzed on comes from these files.</p>
        </div>
        <Button disabled title="Uploading arrives in Phase 3">
          {/* The Figma export of this button's icon is white with one stray ink line;
              brightness-0 + invert makes every stroke white, as in the design. */}
          <Image src="/icons/upload-button.svg" alt="" width={18} height={18} className="brightness-0 invert" />
          Upload notes
        </Button>
      </header>

      <DropZone />

      <p className="-mt-3 flex items-start gap-2 text-caption text-ink-secondary">
        <Image src="/icons/alert-small.svg" alt="" width={16} height={16} className="shrink-0" />
        Your files are sent to Google Gemini to write answers, cards and quizzes. Google may use free-tier requests to
        improve its products.
      </p>

      <DocumentTable />
    </>
  );
}
