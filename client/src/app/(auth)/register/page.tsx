import type { Metadata } from 'next';
import Link from 'next/link';
import { RegisterForm } from '@/components/register/register-form';

export const metadata: Metadata = { title: 'Create account' };

export default function RegisterPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-h1">Create your account</h1>
        <p className="text-ink-secondary">Turn your notes into cited answers, flashcards and quizzes.</p>
      </div>
      <RegisterForm />
      <p className="text-body-sm text-ink-secondary">
        Already have an account?{' '}
        <Link href="/login" className="text-label text-pen hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
