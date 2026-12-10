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

export function CardStack() {
  return (
    <div aria-hidden className="relative h-[236px] w-[440px] shrink-0">
      <RuledCard className="top-[27px] left-[56px] rotate-7" />
      <RuledCard className="top-[5px] left-[59px] -rotate-4" />
      <RuledCard className="top-[14px] left-[40px]">
        <p className="absolute top-[18px] left-[24px] text-caption text-ink-secondary">Entropy</p>
        <p className="absolute top-[18px] left-[272px] text-caption text-ink-tertiary">Card 1 of 12</p>
        <p className="absolute top-[54px] left-[24px] w-[312px] font-heading text-[22px] leading-[30px] font-medium tracking-[-0.4px] text-ink">
          What happens to the entropy of an isolated system over time?
        </p>
        {/* Figma "Citation": highlighter yellow marks content from the student's own notes */}
        <span className="absolute top-[174px] left-[24px] rounded-[4px] bg-marker px-[6px] py-px text-label text-ink">
          p.42
        </span>
      </RuledCard>
    </div>
  );
}
