import type { DocumentDto } from 'core';
import { MaskIcon } from '@/components/ui/mask-icon';

// Figma "Pill" in the chat header: which documents to ask, "All documents (3)" or one of them.
// A native <select> dressed as the pill: the browser gives keyboard use, screen-reader support
// and the phone's own picker for free. appearance-none hides the browser's arrow; ours is the
// Figma chevron, turned to point down.
type DocumentPickerProps = {
  documents: DocumentDto[]; // the ready ones
  value: string | null; // null = all documents
  onChange: (id: string | null) => void;
};

export function DocumentPicker({ documents, value, onChange }: DocumentPickerProps) {
  return (
    <div className="relative flex shrink-0 items-center rounded-full border border-line-strong bg-card focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-pen">
      <MaskIcon src="/icons/docs.svg" className="pointer-events-none absolute left-3 size-4 text-ink-secondary" />
      <select
        aria-label="Documents to ask"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="max-w-[240px] cursor-pointer appearance-none truncate rounded-full bg-transparent py-[7px] pr-8 pl-[35px] text-label outline-none"
      >
        <option value="">All documents ({documents.length})</option>
        {documents.map((doc) => (
          <option key={doc.id} value={doc.id}>
            {doc.title}
          </option>
        ))}
      </select>
      <MaskIcon src="/icons/chevron.svg" className="pointer-events-none absolute right-3 size-3.5 rotate-90 text-ink-secondary" />
    </div>
  );
}
