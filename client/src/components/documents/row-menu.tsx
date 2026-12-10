'use client';

import { useRef, type CSSProperties } from 'react';

// The "..." button at the end of a row and its little menu.
//
// Built on the browser's Popover API instead of React state:
// - `popoverTarget` on the button opens and closes the element with that id, no onClick needed.
// - popover="auto" closes on a click outside or on Escape ("light dismiss"), and shows above
//   everything else (the "top layer"), so the table's overflow cannot clip it.
// - CSS anchor positioning puts it under its button: the button names itself with anchor-name,
//   the menu attaches with position-anchor, and position-area says where. If it would not fit
//   below (last rows), position-try-fallbacks flips it above.
type RowMenuProps = { id: string; label: string; onRename: () => void; onDelete: () => void };

export function RowMenu({ id, label, onRename, onDelete }: RowMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const menuId = `row-menu-${id}`;
  const anchor = `--row-menu-${id}`;

  // Close the menu, then run the action (which opens a dialog).
  const choose = (action: () => void) => () => {
    menu.current?.hidePopover();
    action();
  };

  return (
    <>
      <button
        type="button"
        popoverTarget={menuId}
        aria-label={`Actions for ${label}`}
        style={{ anchorName: anchor } as CSSProperties}
        className="flex size-9 items-center justify-center gap-[3px] rounded-md text-ink-secondary hover:bg-sunken focus-visible:outline-2 focus-visible:outline-pen"
      >
        {[0, 1, 2].map((i) => (
          <span key={i} aria-hidden className="size-1 rounded-full bg-current" />
        ))}
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        style={{ positionAnchor: anchor, positionArea: 'bottom span-left', positionTryFallbacks: 'flip-block' } as CSSProperties}
        // inset-auto + m-0 undo the browser's default popover styles (centred on the screen).
        className="inset-auto m-0 my-1 min-w-36 rounded-md border border-line bg-card p-1 text-body-sm text-ink shadow-[0_8px_24px_#1a1f3b1f]"
      >
        <button type="button" onClick={choose(onRename)} className="block w-full rounded-[6px] px-3 py-2 text-left hover:bg-sunken">
          Rename
        </button>
        <button
          type="button"
          onClick={choose(onDelete)}
          className="block w-full rounded-[6px] px-3 py-2 text-left text-mark-red hover:bg-mark-red-soft"
        >
          Delete
        </button>
      </div>
    </>
  );
}
