import Link from 'next/link';
import type { DocumentDto } from 'core';
import { buttonClasses } from '@/components/ui/button';
import { MaskIcon } from '@/components/ui/mask-icon';
import { StatusBadge } from '@/components/ui/status-badge';

// Figma "Your documents" on the Today screen: the three newest documents with their status.
const SHOWN = 3;

function detail(d: DocumentDto) {
  if (d.status === 'processing') return 'Reading your notes...';
  if (d.status === 'failed') return 'Could not be read';
  const pages = d.pageCount === null ? null : `${d.pageCount} ${d.pageCount === 1 ? 'page' : 'pages'}`;
  return [pages, `${d.topicCount} ${d.topicCount === 1 ? 'topic' : 'topics'}`].filter(Boolean).join(', ');
}

export function RecentDocuments({ documents }: { documents: DocumentDto[] }) {
  return (
    <section aria-labelledby="documents-title" className="flex flex-col gap-1 rounded-lg bg-card px-[21px] pt-[17px] pb-3 shadow-[0_4px_6px_#1a1f3b0f,0_1px_1px_#1a1f3b0f]">
      <div className="flex items-center justify-between gap-3 pb-1">
        <h2 id="documents-title" className="font-heading text-h3">
          Your documents
        </h2>
        <Link href="/documents" className={buttonClasses('ghost', 'py-[9px]')}>
          View all
        </Link>
      </div>
      <ul className="flex flex-col">
        {documents.slice(0, SHOWN).map((d) => (
          <li key={d.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-pen-soft text-pen">
              <MaskIcon src="/icons/docs.svg" className="size-[18px]" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-body text-ink" title={d.title}>
                {d.title}
              </span>
              <span className="text-caption text-ink-tertiary">{detail(d)}</span>
            </div>
            <StatusBadge status={d.status} />
          </li>
        ))}
      </ul>
    </section>
  );
}
