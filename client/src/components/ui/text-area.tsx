'use client';

import { useId, type ComponentProps } from 'react';

// Multi-line version of TextField (same label, border, focus ring and error message).
type TextAreaProps = ComponentProps<'textarea'> & {
  label: string;
  error?: string;
  hint?: string;
};

export function TextArea({ label, error, hint, id, className = '', ...textarea }: TextAreaProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  const message = error ?? hint;

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={inputId} className="text-label">
        {label}
      </label>
      <textarea
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        className={`min-h-40 resize-y rounded-md border bg-card px-4 py-[11px] text-body text-ink outline-none transition-colors placeholder:text-ink-tertiary focus:ring-3 ${
          error ? 'border-mark-red focus:ring-mark-red-soft' : 'border-line-strong focus:border-pen focus:ring-pen-soft'
        }`}
        {...textarea}
      />
      {message && (
        <p id={messageId} className={`text-caption ${error ? 'text-mark-red' : 'text-ink-secondary'}`}>
          {message}
        </p>
      )}
    </div>
  );
}
