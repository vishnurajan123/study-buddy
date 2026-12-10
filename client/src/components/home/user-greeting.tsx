'use client';

import { useState } from 'react';
import { useMe } from '@/hooks/queries/use-me';
import { getErrorMessage } from '@/services/api';

function partOfDay(hour: number) {
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

// Header of the Today page, like Figma: "Good evening, Asha" + "Sunday, 6 December".
// We have no first name yet (only an email), so the greeting has no name; the sidebar shows the email.
export function UserGreeting() {
  const { isPending, isError, error } = useMe();

  if (isPending) {
    // Same height as the loaded header, so the page does not jump when the user arrives.
    return (
      <div className="flex flex-col gap-2" aria-busy>
        <div className="h-[38px] w-72 animate-pulse rounded-md bg-sunken" />
        <div className="h-6 w-40 animate-pulse rounded-md bg-sunken" />
      </div>
    );
  }

  // A 401 is handled globally (logs out, see lib/query-client.ts); this covers other failures.
  if (isError) return <p className="text-mark-red">Could not load your account: {getErrorMessage(error)}</p>;

  return <Greeting />;
}

// A separate component so the clock is read only once the user has loaded, which happens in the
// browser. Next.js prerenders this page at build time (the query is still pending then), so this
// never runs during the build: the build's date and time never get baked into the HTML.
function Greeting() {
  // Read the clock once, when the greeting first mounts, not on every re-render.
  const [now] = useState(() => new Date());
  const today = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="flex flex-col gap-1">
      <h1 className="font-heading text-h1">Good {partOfDay(now.getHours())}</h1>
      <p className="text-ink-secondary">{today}</p>
    </div>
  );
}
