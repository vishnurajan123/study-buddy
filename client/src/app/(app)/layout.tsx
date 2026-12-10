import type { ReactNode } from 'react';
import { Sidebar } from '@/components/layout/sidebar';

// (app) is a route group (the brackets keep it out of the URL), like (auth). Every page inside it
// (/ and /documents for now) gets the Figma sidebar. proxy.ts already sends visitors without a
// session cookie to /login, so nothing here checks the login again.
//
// A layout stays mounted when you move between its pages: the sidebar does not re-render or
// refetch when you go from Today to Documents. Like a tab navigator in React Navigation.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <Sidebar />
      <main className="min-w-0 flex-1 px-6 pt-9 pb-12">
        <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-7">{children}</div>
      </main>
    </div>
  );
}
