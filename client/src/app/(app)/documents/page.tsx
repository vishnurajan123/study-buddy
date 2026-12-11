import type { Metadata } from 'next';
import Image from 'next/image';
import { DocumentTable } from '@/components/documents/document-table';
import { DropZone } from '@/components/documents/drop-zone';
import { UploadButton } from '@/components/documents/upload-button';
import { PageContainer } from '@/components/layout/page-container';

export const metadata: Metadata = { title: 'Documents' };

// /documents, from the Figma "04 Documents" screen: header, drop zone, privacy note, table.
// A Server Component: the static parts are plain HTML; the interactive parts (UploadButton,
// DropZone, DocumentTable) are Client Components inside it.
export default function DocumentsPage() {
  return (
    <PageContainer>
      <header className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-h1">Documents</h1>
          <p className="text-ink-secondary">Everything you ask, review and get quizzed on comes from these files.</p>
        </div>
        <UploadButton />
      </header>

      <DropZone />

      {/* Figma names only Gemini; Phase 4 answers come from Groq first, so the note names every provider. */}
      <p className="-mt-3 flex items-start gap-2 text-caption text-ink-secondary">
        <Image src="/icons/alert-small.svg" alt="" width={16} height={16} className="shrink-0" />
        Excerpts of your files are sent to AI providers (Groq, Google Gemini, OpenRouter) to write answers, topics, cards
        and quizzes. Their free tiers may use requests to improve their products.
      </p>

      <DocumentTable />
    </PageContainer>
  );
}
