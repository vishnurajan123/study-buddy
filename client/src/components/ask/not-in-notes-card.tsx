import Link from 'next/link';
import type { NotInNotes } from 'core';
import { MaskIcon } from '@/components/ui/mask-icon';

// Figma "Assistant not in notes" (FR-11): the notes do not cover the question, so no answer is
// made up. Shown for the server's gate (`data-not-in-notes`, with topics the notes do cover) and
// for the model's own "Your notes don't cover this." (no topics).
type NotInNotesCardProps = { data: NotInNotes; onAsk: (question: string) => void };

export function NotInNotesCard({ data, onAsk }: NotInNotesCardProps) {
  return (
    <div className="flex flex-col gap-2.5 rounded-lg bg-sunken px-[22px] py-[18px]">
      <p className="flex items-center gap-2 text-body font-semibold">
        <MaskIcon src="/icons/alert.svg" className="size-[18px] text-ink-secondary" />
        That isn&apos;t in your notes
      </p>
      {data.reason === 'no-documents' ? (
        <p className="text-ink-secondary">
          There are no processed documents to answer from yet.{' '}
          <Link href="/documents" className="font-semibold text-pen underline-offset-2 hover:underline">
            Upload notes
          </Link>{' '}
          and ask again when they are ready.
        </p>
      ) : (
        <p className="text-ink-secondary">
          I only answer from your documents, so I won&apos;t guess.
          {data.topics.length > 0 && ' Your notes do cover these topics. You could ask about:'}
        </p>
      )}
      {data.topics.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {data.topics.map((topic) => (
            <li key={`${topic.documentTitle}-${topic.name}`}>
              <button
                type="button"
                onClick={() => onAsk(`Explain ${topic.name}.`)}
                title={`${topic.documentTitle}, pages ${topic.pageStart} to ${topic.pageEnd}`}
                className="rounded-full border border-line-strong bg-card px-3 py-[7px] text-left text-label hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen"
              >
                {topic.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
