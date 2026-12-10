'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

// A modal dialog built on the browser's own <dialog> element (like RN's <Modal>).
// showModal() gives us for free: the dark backdrop, focus moved into the dialog and kept there,
// Escape to close, and the rest of the page made unclickable and hidden from screen readers.
//
// Controlled like any React component: the parent owns `open` and gets `onClose` when the user
// closes it (Escape, backdrop click, or a Cancel button that calls onClose).
type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
};

export function Dialog({ open, onClose, title, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // <dialog> is opened and closed with methods, not attributes, so sync it with `open` here.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // The backdrop-click handler below is mouse-only on purpose: keyboard users close with Escape.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Fires on Escape and after close(); tells the parent so its state matches.
      onClose={onClose}
      // A click on the backdrop lands on the <dialog> element itself (the content is a child).
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[min(560px,calc(100%-32px))] rounded-lg border border-line bg-card p-0 text-ink shadow-[0_24px_48px_#1a1f3b29] backdrop:bg-ink/40"
    >
      {/* Content renders only while open, so a form inside starts empty every time. */}
      {open && (
        <div className="flex flex-col gap-5 p-6">
          <h2 id={titleId} className="font-heading text-h2">
            {title}
          </h2>
          {children}
        </div>
      )}
    </dialog>
  );
}
