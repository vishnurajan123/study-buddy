import { NOT_IN_NOTES_ANSWER, type ChatSource } from 'core';
import { MaskIcon } from '@/components/ui/mask-icon';
import type { ChatMessage } from '@/services/chat';
import { AnswerText, citedSources } from './answer-text';
import { NotInNotesCard } from './not-in-notes-card';

// One answer from Study Buddy, from the Figma "Assistant answer" (or "Assistant not in notes").
type AssistantMessageProps = {
  message: ChatMessage;
  activeSourceId: string | null;
  onCite: (message: ChatMessage, source: ChatSource) => void;
  onAsk: (question: string) => void;
  onSimpler?: () => void; // only on the last answer, once it is complete
};

export function AssistantMessage({ message, activeSourceId, onCite, onAsk, onSimpler }: AssistantMessageProps) {
  const text = message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
  const sources = message.parts.find((part) => part.type === 'data-sources')?.data ?? [];
  const notInNotes = message.parts.find((part) => part.type === 'data-not-in-notes')?.data;

  // The model's own refusal (the prompt asks for exactly this sentence) looks like the gate's.
  if (notInNotes || text.trim() === NOT_IN_NOTES_ANSWER) {
    return (
      <article className="flex flex-col gap-2.5">
        <AssistantName />
        <NotInNotesCard data={notInNotes ?? { reason: 'no-match', topics: [] }} onAsk={onAsk} />
      </article>
    );
  }

  const titles = [...new Set((citedSources(text, sources).length ? citedSources(text, sources) : sources).map((s) => s.documentTitle))];
  return (
    <article className="flex flex-col gap-2.5">
      <AssistantName from={titles.join(', ')} />
      <div className="flex flex-col gap-3.5 rounded-lg border border-line bg-card px-6 pt-5 pb-4">
        <AnswerText text={text} sources={sources} activeSourceId={activeSourceId} onCite={(source) => onCite(message, source)} />
        {onSimpler && (
          <>
            <hr className="border-line" />
            <div>
              <button
                type="button"
                onClick={onSimpler}
                className="inline-flex items-center gap-2 rounded-md py-[11px] pr-5 pl-[18px] text-label text-pen hover:bg-pen-soft focus-visible:outline-2 focus-visible:outline-pen"
              >
                <MaskIcon src="/icons/bulb.svg" className="size-[18px]" />
                Explain it simpler
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  );
}

// Figma: the "Assistant mark" (a small navy card with the yellow highlighter stroke), the name,
// and which document the answer came from.
function AssistantName({ from }: { from?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span aria-hidden className="relative size-[26px] shrink-0 overflow-hidden rounded-[7px] bg-ink">
        <span className="absolute top-[10px] left-[4px] h-[6px] w-[18px] rounded-[2px] bg-marker" />
      </span>
      <span className="text-label">Study Buddy</span>
      {from && <span className="truncate text-caption text-ink-tertiary">from {from}</span>}
    </div>
  );
}
