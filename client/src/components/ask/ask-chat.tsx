'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChatSource } from 'core';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useDocuments } from '@/hooks/queries/use-documents';
import { useAskChat } from '@/hooks/use-ask-chat';
import { readChatError, type ChatMessage } from '@/services/chat';
import { citedSources } from './answer-text';
import { AssistantMessage } from './assistant-message';
import { Composer } from './composer';
import { DocumentPicker } from './document-picker';
import { ExplainToggle } from './explain-toggle';
import { SourcePanel } from './source-panel';

// /ask, from the Figma "02 Ask your notes" screen: header (document picker, "Explain like I'm
// new"), the conversation, the composer, and the source panel when a page tag is clicked.
export function AskChat() {
  const chat = useAskChat();
  const documents = useDocuments();
  const ready = documents.data?.filter((doc) => doc.status === 'ready') ?? [];

  const [pickedId, setPickedId] = useState<string | null>(null);
  // A picked document that was deleted since (or is not loaded yet) means "all documents".
  const documentId = ready.some((doc) => doc.id === pickedId) ? pickedId : null;
  const [explainLikeNew, setExplainLikeNew] = useState(false);
  // Which source the panel shows: the answer it belongs to, and the excerpt.
  const [open, setOpen] = useState<{ messageId: string; sourceId: string } | null>(null);

  const busy = chat.status === 'submitted' || chat.status === 'streaming';
  // Sent with each question, next to the messages (chatRequestSchema in core).
  const body = (overrides: { explainLikeNew?: boolean } = {}) => ({
    documentId: documentId ?? undefined,
    explainLikeNew,
    ...overrides,
  });
  const ask = (text: string) => {
    if (busy) return;
    void chat.sendMessage({ text }, { body: body() });
  };
  // "Explain it simpler": the last answer again, in "explain like I'm new" style. regenerate()
  // replaces the last answer instead of adding the question a second time.
  const simpler = () => void chat.regenerate({ body: body({ explainLikeNew: true }) });

  const last = chat.messages.at(-1);
  const openMessage = open && chat.messages.find((m) => m.id === open.messageId);

  return (
    <div className="flex lg:h-screen">
      <section aria-label="Chat" className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 px-6 pt-8 pb-5 lg:pr-9">
          <div className="min-w-[220px] flex-1">
            <h1 className="font-heading text-h1">Ask your notes</h1>
            <p className="mt-1 text-body-sm text-ink-secondary">Answers come only from your documents.</p>
          </div>
          <DocumentPicker documents={ready} value={documentId} onChange={setPickedId} />
          <ExplainToggle on={explainLikeNew} onChange={setExplainLikeNew} />
        </header>

        <Conversation messages={chat.messages} status={chat.status}>
          {chat.messages.length === 0 && <EmptyState />}
          {chat.messages.map((message) =>
            message.role === 'user' ? (
              <UserMessage key={message.id} message={message} />
            ) : (
              <AssistantMessage
                key={message.id}
                message={message}
                activeSourceId={open?.messageId === message.id ? open.sourceId : null}
                onCite={(m, source) => setOpen({ messageId: m.id, sourceId: source.id })}
                onAsk={ask}
                onSimpler={message === last && chat.status === 'ready' ? simpler : undefined}
              />
            ),
          )}
          {chat.status === 'submitted' && <Thinking />}
          {chat.error && (
            <div className="flex flex-col items-start gap-3">
              <FormAlert>{readChatError(chat.error).message}</FormAlert>
              <Button variant="secondary" onClick={() => void chat.regenerate({ body: body() })}>
                Try again
              </Button>
            </div>
          )}
        </Conversation>

        {/* Phones: the page scrolls, and the composer stays at the bottom of the screen. */}
        <div className="sticky bottom-0 bg-paper px-4 pt-4 pb-7 lg:px-2">
          <div className="mx-auto max-w-[720px]">
            <Composer busy={busy} onSend={ask} onStop={() => void chat.stop()} />
          </div>
        </div>
      </section>

      {openMessage && (
        <SourcePanel
          sources={panelSources(openMessage, open.sourceId)}
          activeId={open.sourceId}
          documents={documents.data ?? []}
          onSelect={(source) => setOpen({ messageId: open.messageId, sourceId: source.id })}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

// The scrolling list of messages. Keeps the newest one in view while you are at the bottom;
// once you scroll up to read, it stops pulling you down.
function Conversation({ messages, status, children }: { messages: ChatMessage[]; status: string; children: React.ReactNode }) {
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(true);

  useEffect(() => {
    if (stuck) endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, status, stuck]);

  return (
    <div
      ref={listRef}
      // Wide screens: this box scrolls (the page has the height of the window).
      onScroll={(e) => {
        const el = e.currentTarget;
        setStuck(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
      }}
      className="flex-1 px-4 lg:overflow-y-auto lg:px-2"
    >
      {/* aria-live is on the status line only: reading every streamed word aloud would be noise. */}
      <p className="sr-only" aria-live="polite">
        {status === 'submitted' ? 'Searching your notes' : status === 'streaming' ? 'Answering' : ''}
      </p>
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 pt-3 pb-2">
        {children}
        <div ref={endRef} />
      </div>
    </div>
  );
}

function UserMessage({ message }: { message: ChatMessage }) {
  const text = message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
  return (
    <div className="flex justify-end">
      {/* Figma: ink bubble, white text, the corner nearest the composer less rounded. */}
      <p className="max-w-[85%] rounded-[18px] rounded-br-[6px] bg-ink px-[18px] py-3 whitespace-pre-wrap text-white">{text}</p>
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex items-center gap-2 text-body-sm text-ink-secondary">
      <span aria-hidden className="relative size-[26px] shrink-0 overflow-hidden rounded-[7px] bg-ink">
        <span className="absolute top-[10px] left-[4px] h-[6px] w-[18px] animate-pulse rounded-[2px] bg-marker" />
      </span>
      Searching your notes…
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-8 text-center">
      <p className="font-heading text-h3">Ask anything about your documents</p>
      <p className="mx-auto mt-2 max-w-[460px] text-body-sm text-ink-secondary">
        Every answer cites the page it comes from. If your notes do not cover a question, Study Buddy says so instead of
        guessing.
      </p>
    </div>
  );
}

// The tabs of the source panel: the excerpts the answer cites, plus the one clicked.
function panelSources(message: ChatMessage, sourceId: string): ChatSource[] {
  const text = message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
  const sources = message.parts.find((part) => part.type === 'data-sources')?.data ?? [];
  const cited = citedSources(text, sources);
  const clicked = sources.find((s) => s.id === sourceId);
  return clicked && !cited.includes(clicked) ? [...cited, clicked] : cited;
}
