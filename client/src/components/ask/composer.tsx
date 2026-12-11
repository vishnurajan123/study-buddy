import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { CHAT_QUESTION_MAX_CHARS } from 'core';
import { MaskIcon } from '@/components/ui/mask-icon';

// Figma "Composer": the question box and the Send button (the one primary action of the page).
// Enter sends, Shift+Enter starts a new line. While an answer streams, Send becomes Stop.
type ComposerProps = { busy: boolean; onSend: (text: string) => void; onStop: () => void };

export function Composer({ busy, onSend, onStop }: ComposerProps) {
  const [text, setText] = useState('');
  const question = text.trim();

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!question || busy) return;
    onSend(question);
    setText('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // isComposing: an IME (e.g. Japanese input) uses Enter to confirm a word, not to send.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col items-center gap-2.5">
      <div className="flex w-full items-center gap-3 rounded-lg border border-line-strong bg-card py-2 pr-2 pl-5 shadow-[0_6px_20px_#1a1f3b0f] focus-within:border-pen">
        <textarea
          aria-label="Your question"
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={CHAT_QUESTION_MAX_CHARS}
          placeholder="Ask a question about your notes"
          // field-sizing: content: the box grows with the text, up to max-h, then scrolls.
          className="max-h-40 min-h-6 flex-1 resize-none bg-transparent text-body outline-none field-sizing-content placeholder:text-ink-tertiary"
        />
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop the answer"
            className="flex size-[42px] shrink-0 items-center justify-center rounded-md bg-pen hover:bg-pen/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen"
          >
            <span aria-hidden className="size-3.5 rounded-[3px] bg-white" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!question}
            aria-label="Send"
            className="flex size-[42px] shrink-0 items-center justify-center rounded-md bg-pen text-white hover:bg-pen/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen disabled:cursor-not-allowed disabled:opacity-60"
          >
            <MaskIcon src="/icons/send.svg" className="size-[18px]" />
          </button>
        )}
      </div>
      <p className="text-center text-caption text-ink-tertiary">Click a yellow page tag to see the exact text it came from.</p>
    </form>
  );
}
