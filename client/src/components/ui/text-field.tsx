'use client';

import { useId, type ComponentProps, type ReactNode } from 'react';

// A labelled text input. The box follows the Figma "Composer" input: white card, strong line
// border, Body/Default text, tertiary placeholder.
//
// Works with React Hook Form: `{...register('email')}` passes name, onChange, onBlur and ref,
// which land on the <input> through `...input` (in React 19, `ref` is an ordinary prop).
type TextFieldProps = ComponentProps<'input'> & {
  label: string;
  error?: string; // shown in red under the input, replaces the hint
  hint?: string;
  trailing?: ReactNode; // e.g. the Show/Hide button of a password field
};

export function TextField({ label, error, hint, trailing, id, className = '', ...input }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const messageId = `${inputId}-message`;
  const message = error ?? hint;

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={inputId} className="text-label">
        {label}
      </label>
      <div
        className={`flex items-center gap-2 rounded-md border bg-card pr-2 transition-colors focus-within:ring-3 ${
          error
            ? 'border-mark-red focus-within:ring-mark-red-soft'
            : 'border-line-strong focus-within:border-pen focus-within:ring-pen-soft'
        }`}
      >
        <input
          id={inputId}
          // Screen readers announce the field as invalid and read the message with it.
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          className="min-w-0 flex-1 rounded-md bg-transparent py-[11px] pl-4 text-body text-ink outline-none placeholder:text-ink-tertiary"
          {...input}
        />
        {trailing}
      </div>
      {message && (
        <p id={messageId} className={`text-caption ${error ? 'text-mark-red' : 'text-ink-secondary'}`}>
          {message}
        </p>
      )}
    </div>
  );
}
