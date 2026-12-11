import type { ReactNode } from 'react';

// The padding and the 1104px column of the Figma page frames (Today, Documents). Not part of the
// (app) layout itself, because /ask needs the full width and height for its chat and source panel.
export function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="px-6 pt-9 pb-12">
      <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-7">{children}</div>
    </div>
  );
}
