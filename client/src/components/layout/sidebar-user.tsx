'use client';

import Image from 'next/image';
import { useLogout } from '@/hooks/mutations/use-logout';
import { useMe } from '@/hooks/queries/use-me';

// Bottom of the sidebar (Figma "User"): avatar with initials, name, Log out icon button.
// We have no name yet, only an email, so the part before the @ stands in for the name.
export function SidebarUser() {
  const { data: user } = useMe(); // same ['me'] cache entry as the Today greeting: one request
  const logout = useLogout();

  const handle = user?.email.split('@')[0] ?? '';
  const initials = handle.slice(0, 2).toUpperCase();

  return (
    <div className="flex items-center gap-[10px]">
      <div
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pen-soft text-label text-pen"
      >
        {initials}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {user ? (
          <>
            <span className="truncate text-body font-semibold">{handle}</span>
            <span className="truncate text-caption text-ink-tertiary" title={user.email}>
              {user.email}
            </span>
          </>
        ) : (
          // Loading: grey bars the size of the two lines.
          <>
            <span className="my-1 h-4 w-20 animate-pulse rounded bg-sunken" />
            <span className="h-3 w-32 animate-pulse rounded bg-sunken" />
          </>
        )}
      </div>
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        // An icon-only button needs a text label for screen readers; title shows it on hover.
        aria-label="Log out"
        title="Log out"
        className="flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-sunken focus-visible:outline-2 focus-visible:outline-pen disabled:opacity-50"
      >
        <Image src="/icons/logout-sidebar.svg" alt="" width={18} height={18} />
      </button>
    </div>
  );
}
