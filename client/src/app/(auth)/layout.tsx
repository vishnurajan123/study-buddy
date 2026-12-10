import type { ReactNode } from 'react';
import { CardStack } from '@/components/auth/card-stack';
import { Logo } from '@/components/ui/logo';

// (auth) is a "route group": the parentheses keep it out of the URL (/login, not /auth/login).
// It lets /login and /register share this layout without the rest of the app getting it.
//
// Layout: the form on the left on the paper background; on wide screens, a navy panel on the
// right styled like the Today screen's "Review hero" (ink background, xl radius, white Display text).
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-1 gap-6 p-4 lg:p-6">
      <div className="flex flex-1 flex-col px-4 py-6 lg:px-10">
        <Logo />
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
      </div>

      <aside className="hidden w-[52%] max-w-[720px] flex-col justify-center gap-12 overflow-hidden rounded-xl bg-ink px-12 py-11 lg:flex">
        <div className="flex flex-col gap-[14px]">
          <h2 className="font-heading text-display text-white">Your notes, ready to study.</h2>
          <p className="max-w-[460px] text-body-lg text-white/78">
            Upload your lecture notes and PDFs. Ask questions and get answers that cite the page, then turn them into
            flashcards and quizzes.
          </p>
        </div>
        <CardStack />
      </aside>
    </div>
  );
}
