import type { ReactNode } from 'react';

// The stack of ruled index cards from the Figma "Review hero" (Today screen), reused as the
// picture on the auth screens. Purely decorative, so it is hidden from screen readers.
// Positions, rotations and line spacing are copied from the Figma layers.

const RULE_TOPS = [76, 106, 136, 166, 196]; // pen-blue ruled lines; the red margin line sits at 44

function RuledCard({ className = '', children }: { className?: string; children?: ReactNode }) {
  return (
    <div
      className={`absolute h-[210px] w-[360px] overflow-hidden rounded-[10px] bg-card shadow-[0_12px_28px_0_#05081a59] ${className}`}
    >
      <div className="absolute top-[44px] left-0 h-[1.5px] w-full bg-mark-red opacity-55" />
      {RULE_TOPS.map((top) => (
        <div key={top} className="absolute left-0 h-px w-full bg-pen opacity-14" style={{ top }} />
      ))}
      {children}
    </div>
  );
}

// What the front card shows. The default is Figma's sample card (auth screens, the empty Today
// page, where it is an illustration). Today passes the student's own next card; null = ruled
// lines only (while that card is loading).
export type StackPreview = { topicName: string; label: string; front: string; page: number | null };

const SAMPLE: StackPreview = {
  topicName: 'Entropy',
  label: 'Card 1 of 12',
  front: 'What happens to the entropy of an isolated system over time?',
  page: 42,
};

export function CardStack({ preview = SAMPLE }: { preview?: StackPreview | null }) {
  return (
    <div aria-hidden className="relative h-[236px] w-[440px] shrink-0">
      <RuledCard className="top-[27px] left-[56px] rotate-7" />
      <RuledCard className="top-[5px] left-[59px] -rotate-4" />
      <RuledCard className="top-[14px] left-[40px]">
        {preview && (
          <>
            <p className="absolute top-[18px] left-[24px] w-[220px] truncate text-caption text-ink-secondary">{preview.topicName}</p>
            <p className="absolute top-[18px] right-[24px] text-caption text-ink-tertiary">{preview.label}</p>
            {/* line-clamp-3: a long question stops after three ruled lines with "..." */}
            <p className="absolute top-[54px] left-[24px] line-clamp-3 w-[312px] font-heading text-[22px] leading-[30px] font-medium tracking-[-0.4px] text-ink">
              {preview.front}
            </p>
            {/* Figma "Citation": highlighter yellow marks content from the student's own notes */}
            {preview.page !== null && (
              <span className="absolute top-[174px] left-[24px] rounded-[4px] bg-marker px-[6px] py-px text-label text-ink">
                p.{preview.page}
              </span>
            )}
          </>
        )}
      </RuledCard>
    </div>
  );
}
