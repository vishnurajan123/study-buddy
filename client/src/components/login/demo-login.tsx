'use client';

import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useDemoLogin } from '@/hooks/mutations/use-demo-login';
import { getErrorMessage } from '@/services/api';

// The "Try the demo" box on the login page. A secondary button: "Log in" stays the one primary
// button of the view.
export function DemoLogin() {
  const demo = useDemoLogin();

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4">
      <div className="flex flex-col gap-1">
        <p className="text-label">Just looking?</p>
        <p className="text-body-sm text-ink-secondary">
          Open a shared demo account with two articles, flashcards and a few days of review history. No sign-up.
        </p>
      </div>
      {demo.isError && <FormAlert>{getErrorMessage(demo.error)}</FormAlert>}
      <Button variant="secondary" onClick={() => demo.mutate()} disabled={demo.isPending || demo.isSuccess} className="w-full">
        {demo.isPending || demo.isSuccess ? 'Opening the demo…' : 'Try the demo'}
      </Button>
    </div>
  );
}
