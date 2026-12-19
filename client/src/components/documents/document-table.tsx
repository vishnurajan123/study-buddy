'use client';

import { useState, type ReactNode } from 'react';
import type { DocumentDto } from 'core';
import { Button } from '@/components/ui/button';
import { MaskIcon } from '@/components/ui/mask-icon';
import { StatusBadge } from '@/components/ui/status-badge';
import { useDocuments } from '@/hooks/queries/use-documents';
import { getErrorMessage } from '@/services/api';
import { DeleteDialog, RenameDialog } from './document-dialogs';
import { FindTopicsButton } from './find-topics-button';
import { RowMenu } from './row-menu';
import { TopicsDialog } from './topics-dialog';

// Figma "Document table": the student's documents with pages, topics, status and date (FR-5, FR-7).
// A real <table>: screen readers announce rows and column names without any extra ARIA.
// Column widths are the Figma ones; on narrow screens the table scrolls sideways inside its card.
const COLUMNS = [
  { label: 'Name', width: undefined }, // takes the remaining space
  { label: 'Pages', width: 106 },
  { label: 'Topics', width: 106 },
  { label: 'Status', width: 166 },
  { label: 'Added', width: 116 },
  { label: 'Actions', width: 56, hidden: true }, // the "..." menu; name kept for screen readers
];

const CELL = 'px-2 first:pl-5 last:pr-5';

// Which dialog is open, for which document. null = none.
type Action = { kind: 'rename' | 'delete' | 'topics'; doc: DocumentDto } | null;

export function DocumentTable() {
  const documents = useDocuments();
  const [action, setAction] = useState<Action>(null);

  return (
    // relative: the sr-only texts in the table are position:absolute, and an absolute element is
    // placed against its nearest positioned ancestor. Without this one, they escaped the scroll
    // box and made the whole page scroll sideways on a phone.
    <div className="relative overflow-x-auto rounded-lg border border-line bg-card">
      <table className="w-full min-w-[720px] table-fixed border-collapse text-left">
        <caption className="sr-only">Your documents</caption>
        <thead className="bg-paper text-caption text-ink-tertiary">
          <tr>
            {COLUMNS.map((column) => (
              <th key={column.label} scope="col" style={{ width: column.width }} className={`${CELL} py-[10px] font-medium`}>
                <span className={column.hidden ? 'sr-only' : undefined}>{column.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {documents.isPending ? (
            <SkeletonRows />
          ) : documents.isError ? (
            <MessageRow title="Could not load your documents" text={getErrorMessage(documents.error)}>
              <Button variant="secondary" className="mt-4" onClick={() => documents.refetch()}>
                Try again
              </Button>
            </MessageRow>
          ) : documents.data.length === 0 ? (
            <MessageRow title="No documents yet" text="Files you upload will be listed here with their status." />
          ) : (
            <DocumentRows docs={documents.data} onAction={setAction} />
          )}
        </tbody>
      </table>

      <RenameDialog doc={action?.kind === 'rename' ? action.doc : null} onClose={() => setAction(null)} />
      <DeleteDialog doc={action?.kind === 'delete' ? action.doc : null} onClose={() => setAction(null)} />
      <TopicsDialog doc={action?.kind === 'topics' ? action.doc : null} onClose={() => setAction(null)} />
    </div>
  );
}

// A separate component so the clock is read only once documents have loaded, in the browser.
// The page is prerendered at build time with the query still pending, so this never runs during
// the build (reading the time there fails the build: the HTML would contain the build's date).
function DocumentRows({ docs, onAction }: { docs: DocumentDto[]; onAction: (a: Action) => void }) {
  const [now] = useState(() => new Date());
  return docs.map((doc) => (
    <tr key={doc.id} className="border-t border-line">
      <td className={`${CELL} py-4`}>
        <div className="flex items-center gap-3">
          <div
            className={`flex size-9 shrink-0 items-center justify-center rounded-md ${
              doc.status === 'failed' ? 'bg-mark-red-soft text-mark-red' : 'bg-sunken text-ink-secondary'
            }`}
          >
            <MaskIcon src={doc.source === 'paste' ? '/icons/edit.svg' : '/icons/docs.svg'} className="size-[18px]" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-body font-semibold" title={doc.title}>
              {doc.title}
            </p>
            <RowNote doc={doc} />
          </div>
        </div>
      </td>
      <td className={CELL}>{doc.pageCount ?? '-'}</td>
      <td className={CELL}>
        {doc.topicCount > 0 ? (
          <button
            type="button"
            onClick={() => onAction({ kind: 'topics', doc })}
            aria-label={`Show the ${doc.topicCount} topics of ${doc.title}`}
            className="rounded-sm font-semibold text-pen underline-offset-2 hover:underline"
          >
            {doc.topicCount}
          </button>
        ) : doc.status === 'ready' ? (
          <FindTopicsButton doc={doc} />
        ) : (
          '-'
        )}
      </td>
      <td className={CELL}>
        <StatusBadge status={doc.status} />
      </td>
      <td className={CELL}>{formatAdded(doc.createdAt, now)}</td>
      <td className={CELL}>
        <RowMenu
          id={doc.id}
          label={doc.title}
          onRename={() => onAction({ kind: 'rename', doc })}
          onDelete={() => onAction({ kind: 'delete', doc })}
        />
      </td>
    </tr>
  ));
}

// The small line under a document's name: why it failed, which pages had no text, or where it came from.
function RowNote({ doc }: { doc: DocumentDto }) {
  if (doc.status === 'failed' && doc.error) return <p className="text-caption text-mark-red">{doc.error}</p>;
  if (doc.status === 'processing') return <p className="text-caption text-ink-tertiary">Reading the text and finding topics…</p>;
  if (doc.emptyPages.length > 0) {
    // FR-6: the rest of the document works; these pages are left out of answers, cards and quizzes.
    return <p className="text-caption text-mark-amber">No selectable text on {pageList(doc.emptyPages)}, skipped</p>;
  }
  if (doc.source === 'paste') return <p className="text-caption text-ink-tertiary">Pasted notes</p>;
  return null;
}

// [2] -> "page 2"; [2, 5, 9] -> "pages 2, 5, 9"; long lists are shortened.
function pageList(pages: number[]): string {
  if (pages.length === 1) return `page ${pages[0]}`;
  const shown = pages.slice(0, 5).join(', ');
  return `pages ${shown}${pages.length > 5 ? ` and ${pages.length - 5} more` : ''}`;
}

// "Today", "2 Dec", or "2 Dec 2025" for another year (like the Figma table).
function formatAdded(iso: string, now: Date): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return 'Today';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  });
}

function SkeletonRows() {
  return [0, 1, 2].map((i) => (
    <tr key={i} className="border-t border-line" aria-hidden>
      <td colSpan={COLUMNS.length} className="px-5 py-4">
        <div className="h-9 animate-pulse rounded-md bg-sunken" />
      </td>
    </tr>
  ));
}

function MessageRow({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <tr className="border-t border-line">
      <td colSpan={COLUMNS.length} className="px-5 py-12 text-center">
        <p className="text-body font-semibold">{title}</p>
        <p className="text-body-sm text-ink-secondary">{text}</p>
        {children}
      </td>
    </tr>
  );
}
