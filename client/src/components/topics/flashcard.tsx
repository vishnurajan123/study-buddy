'use client';

import type { CSSProperties, ReactNode } from 'react';
import type { CardDto } from 'core';
import { Citation } from '@/components/ui/citation';
import { MaskIcon } from '@/components/ui/mask-icon';

// Figma "Flashcard (answer side)" from the Review session screen: an index card with a red margin
// rule under the question and pen-blue ruled lines, the answer written on the lines. Figma has no
// question side; it is the same card with the question written large on the lines instead.
//
// The flip is CSS 3D. Both faces sit in the same grid cell (so the card is as tall as the taller
// face), the back face is turned 180° in advance, and backface-hidden hides whichever face points
// away. Flipping turns the whole card 180° around its vertical axis. `inert` takes the hidden face
// out of the keyboard order and away from screen readers, so only the visible side can be used.
// Only the fields the card shows: a topic's card (CardDto) and a review card (ReviewCardDto) both fit.
export type FlashcardContent = Pick<CardDto, 'front' | 'back' | 'chunkId' | 'sourcePage' | 'reported'>;

type FlashcardProps = {
  card: FlashcardContent;
  topicName: string;
  documentTitle: string;
  flipped: boolean;
  onFlip: () => void;
  onEdit: () => void;
  onReport: () => void;
  onShowSource: (chunkId: string) => void;
  reporting: boolean;
};

export function Flashcard({ card, topicName, documentTitle, flipped, onFlip, onEdit, onReport, onShowSource, reporting }: FlashcardProps) {
  return (
    <div className="perspective-[1600px]">
      <div
        className={`grid transform-3d transition-transform duration-500 ease-out motion-reduce:transition-none ${flipped ? 'rotate-y-180' : ''}`}
      >
        <Face hidden={flipped} label="Question side">
          {/* Where the answer side shows the question, the question side names the topic. */}
          <CardHeader>
            <p className="text-caption text-ink-tertiary">Question</p>
            <p className="text-body-lg text-ink-secondary">{topicName}</p>
          </CardHeader>
          <Lines>
            <p className="font-heading text-[length:var(--card-text)] leading-[var(--rule)] font-medium tracking-[-0.4px] text-ink">{card.front}</p>
          </Lines>
          <footer className="flex items-center gap-2.5 px-6 pb-4 sm:px-9">
            <p className="flex-1 text-caption text-ink-tertiary">Think of the answer, then turn the card.</p>
            <button
              type="button"
              onClick={onFlip}
              className="rounded-md bg-pen px-4 py-[11px] text-label text-white hover:bg-pen/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen"
            >
              Show answer
            </button>
          </footer>
        </Face>

        <Face hidden={!flipped} back label="Answer side">
          <CardHeader>
            <p className="text-caption text-ink-tertiary">Question</p>
            <p className="text-body-lg text-ink-secondary">{card.front}</p>
          </CardHeader>
          <Lines>
            <p className="font-heading text-[length:var(--card-text)] leading-[var(--rule)] font-medium tracking-[-0.4px] text-ink">{card.back}</p>
          </Lines>
          {/* Figma "Card footer": citation, document, Edit, Report wrong card. */}
          <footer className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-6 pb-4 sm:px-9">
            {card.chunkId && card.sourcePage !== null ? (
              <Citation page={card.sourcePage} onClick={() => onShowSource(card.chunkId!)} />
            ) : (
              <span className="text-caption text-ink-tertiary">Your card</span>
            )}
            <p className="min-w-0 flex-1 truncate text-caption text-ink-tertiary">{documentTitle}</p>
            <FooterButton onClick={onEdit} icon="/icons/edit.svg" className="text-pen hover:bg-pen-soft">
              Edit
            </FooterButton>
            {card.reported ? (
              <span className="px-3 text-label text-mark-amber">Reported</span>
            ) : (
              <FooterButton onClick={onReport} icon="/icons/flag.svg" disabled={reporting} className="text-ink-secondary hover:bg-sunken">
                {/* Phones show only the flag (Figma mobile card); screen readers always get the words. */}
                <span className="sr-only sm:not-sr-only">Report wrong card</span>
              </FooterButton>
            )}
          </footer>
        </Face>
      </div>
    </div>
  );
}

// One side of the card. The card's own size and the ruled-line spacing come from CSS variables:
// 32 px lines on phones (Figma "06 Review session (mobile)"), 40 px from the sm breakpoint up.
function Face({ hidden, back = false, label, children }: { hidden: boolean; back?: boolean; label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      inert={hidden}
      className={`flex min-h-[420px] flex-col overflow-hidden rounded-[14px] bg-card shadow-[0_18px_44px_#1a1f3b1a,0_2px_4px_#1a1f3b0f] backface-hidden [--card-text:22px] [--rule:32px] [grid-area:1/1] sm:min-h-[440px] sm:[--card-text:30px] sm:[--rule:40px] ${back ? 'rotate-y-180' : ''}`}
    >
      {children}
    </section>
  );
}

// The part above the red margin rule (Figma: rule at 118 px, question text from 30 px). The rule
// is a 1.5 px line element, not a border: browsers round border widths to whole pixels (1.5 -> 1).
function CardHeader({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-[90px] flex-col gap-1.5 px-6 pt-6 pb-5 sm:min-h-[118px] sm:px-11 sm:pt-[30px]">
      {children}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[1.5px] bg-mark-red opacity-50" />
    </div>
  );
}

// The ruled writing area. The lines are one repeating gradient: transparent for (rule - 1) px,
// then 1 px of pen blue at 13%, so they sit exactly one line-height apart, under each text line.
const RULED: CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(to bottom, transparent 0 calc(var(--rule) - 1px), color-mix(in srgb, var(--color-pen) 13%, transparent) calc(var(--rule) - 1px) var(--rule))',
};

function Lines({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex-1 px-6 pt-5 pb-6 sm:px-11 sm:pt-6">
      <div aria-hidden className="absolute inset-x-0 top-[calc(var(--rule)/2)] bottom-2" style={RULED} />
      <div className="relative">{children}</div>
    </div>
  );
}

type FooterButtonProps = { onClick: () => void; icon: string; className: string; disabled?: boolean; children: ReactNode };

function FooterButton({ onClick, icon, className, disabled, children }: FooterButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-2 rounded-md px-3 py-[11px] text-label sm:pr-5 sm:pl-[18px] focus-visible:outline-2 focus-visible:outline-pen disabled:opacity-60 ${className}`}
    >
      <MaskIcon src={icon} className="size-[18px]" />
      {children}
    </button>
  );
}

// Figma "Queued card": a card still ahead, peeking out behind the current one.
export function QueuedCard({ className }: { className: string }) {
  return <div aria-hidden className={`absolute inset-0 rounded-[14px] bg-card shadow-[0_18px_44px_#1a1f3b1a,0_2px_4px_#1a1f3b0f] ${className}`} />;
}
