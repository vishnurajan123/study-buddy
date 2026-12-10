import Image from 'next/image';
import type { ReactNode } from 'react';

// Error banner for a whole form (e.g. "Invalid email or password"). Styled like the Figma
// "Weak topics callout": red-soft background, an icon, Body/Small text.
// role="alert" makes screen readers announce it as soon as it appears.
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md bg-mark-red-soft px-4 py-3 text-body-sm text-ink">
      {/* Decorative: the text says what is wrong. Icon from the Figma file (Icon/alert). */}
      <Image src="/icons/alert.svg" alt="" width={18} height={18} className="mt-[1px] shrink-0" />
      <p>{children}</p>
    </div>
  );
}
