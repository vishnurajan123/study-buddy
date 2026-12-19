import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DemoOffer } from '@/components/login/demo-offer';
import { LoginForm } from '@/components/login/login-form';

export const metadata: Metadata = { title: 'Log in' };

// A Server Component: the static text renders on the server; only <LoginForm> runs in the browser.
export default function LoginPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-h1">Welcome back</h1>
        <p className="text-ink-secondary">Log in to see what is due for review today.</p>
      </div>
      <LoginForm />
      {/* Asks the API at request time; nothing shows until it answers, or if there is no demo. */}
      <Suspense fallback={null}>
        <DemoOffer />
      </Suspense>
      <p className="text-body-sm text-ink-secondary">
        New to Study Buddy?{' '}
        <Link href="/register" className="text-label text-pen hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
