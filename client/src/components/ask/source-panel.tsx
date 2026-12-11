import { useEffect, useRef } from 'react';
import type { ChatSource, DocumentDto } from 'core';
import { FormAlert } from '@/components/ui/form-alert';
import { MaskIcon } from '@/components/ui/mask-icon';
import { useChunk } from '@/hooks/queries/use-chunk';
import { getErrorMessage } from '@/services/api';

// Figma "Source panel" (FR-10): the exact text a citation came from. Tabs switch between the
// excerpts the answer cites. Wide screens: a column on the right. Phones: it covers the screen.
//
// Not built: Figma's "Open full document" (there is no file viewer yet), and the highlighted
// sentence inside the page (we know which excerpt an answer used, not which sentence of it).
type SourcePanelProps = {
  sources: ChatSource[]; // the tabs
  activeId: string;
  documents: DocumentDto[];
  onSelect: (source: ChatSource) => void;
  onClose: () => void;
};

export function SourcePanel({ sources, activeId, documents, onSelect, onClose }: SourcePanelProps) {
  const active = sources.find((s) => s.id === activeId) ?? sources[0];
  const chunk = useChunk(active?.id ?? null);
  const pageCount = documents.find((d) => d.id === active?.documentId)?.pageCount;
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move keyboard focus into the panel when it opens, so the next Tab is inside it.
  useEffect(() => headingRef.current?.focus(), []);

  // Escape closes the panel, wherever the focus is.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!active) return null;
  return (
    <aside
      aria-labelledby="source-heading"
      className="fixed inset-0 z-30 flex flex-col gap-5 overflow-y-auto bg-card px-7 pt-8 pb-7 lg:static lg:z-auto lg:h-screen lg:w-[440px] lg:shrink-0 lg:border-l lg:border-line"
    >
      <div className="flex items-center">
        <h2 id="source-heading" ref={headingRef} tabIndex={-1} className="flex-1 font-heading text-h2 outline-none">
          Source
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the source"
          className="rounded-md p-1 text-ink-secondary hover:bg-sunken focus-visible:outline-2 focus-visible:outline-pen"
        >
          <MaskIcon src="/icons/close.svg" />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-sunken">
          <MaskIcon src="/icons/docs.svg" className="text-ink-secondary" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-body font-semibold">{active.documentTitle}</p>
          <p className="text-caption text-ink-tertiary">
            {pagesLabel(active)}
            {pageCount ? ` of ${pageCount}` : ''}
          </p>
        </div>
      </div>

      {sources.length > 1 && (
        <div role="tablist" aria-label="Cited pages" className="flex gap-1 rounded-md bg-sunken p-1">
          {sources.map((source) => {
            const selected = source.id === active.id;
            return (
              <button
                key={source.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelect(source)}
                title={source.documentTitle}
                className={`min-w-0 flex-1 truncate rounded-sm px-2 py-[7px] text-label focus-visible:outline-2 focus-visible:outline-pen ${
                  selected ? 'bg-card text-ink shadow-[0_1px_3px_#1a1f3b14]' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {pagesLabel(source)}
              </button>
            );
          })}
        </div>
      )}

      <div role="tabpanel" className="flex-1 rounded-md border border-line bg-paper px-[26px] py-7">
        {chunk.isPending ? (
          <p className="text-body-sm text-ink-secondary">Loading the text…</p>
        ) : chunk.isError ? (
          <FormAlert>{getErrorMessage(chunk.error)}</FormAlert>
        ) : (
          <div className="flex flex-col gap-3.5 font-notes text-notes text-ink">
            {toParagraphs(chunk.data.text).map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function pagesLabel(source: ChatSource): string {
  return source.pageStart === source.pageEnd ? `Page ${source.pageStart}` : `Pages ${source.pageStart}-${source.pageEnd}`;
}

// PDF text keeps the line breaks of the printed page, so a sentence can break in the middle.
// For reading, rejoin the lines, and start a new paragraph only where a line ends a sentence
// (".", "?", "!" or ":", maybe followed by a reference like [4]). The words stay exactly as stored.
export function toParagraphs(text: string): string[] {
  const paragraphs: string[] = [];
  let current = '';
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (!line) continue;
    current = current ? `${current} ${line}` : line;
    if (/[.?!:]["”)]?(\[\d+\])*$/.test(line)) {
      paragraphs.push(current);
      current = '';
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs;
}
