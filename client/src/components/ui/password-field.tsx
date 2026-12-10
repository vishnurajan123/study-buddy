'use client';

import { useState, type ComponentProps } from 'react';
import { TextField } from './text-field';

// TextField with a Show/Hide toggle. A toggle instead of a "confirm password" field:
// the user can check what they typed without typing it twice.
export function PasswordField(props: Omit<ComponentProps<typeof TextField>, 'type' | 'trailing'>) {
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          className="rounded-[6px] px-2 py-1 text-label text-pen hover:bg-pen-soft focus-visible:outline-2 focus-visible:outline-pen"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      }
    />
  );
}
