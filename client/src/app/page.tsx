import { ApiStatus } from '@/components/home/api-status';
import { UserGreeting } from '@/components/home/user-greeting';
import { Navbar } from '@/components/layout/navbar';

// Home, for logged-in users only: proxy.ts redirects visitors without a session cookie to /login.
// The sidebar and the real dashboard content come with the rest of Phase 2.
export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-[1152px] flex-1 flex-col gap-9 px-6 py-6">
      <Navbar />
      <main className="flex flex-col gap-7">
        <UserGreeting />
        <ApiStatus />
      </main>
    </div>
  );
}
