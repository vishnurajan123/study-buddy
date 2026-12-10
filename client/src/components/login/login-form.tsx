'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from 'core';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { TextField } from '@/components/ui/text-field';
import { useLogin } from '@/hooks/mutations/use-login';
import { getErrorMessage } from '@/services/api';

export function LoginForm() {
  const login = useLogin();

  // React Hook Form keeps the field values and errors (no useState per field).
  // zodResolver checks them with the same schema the API uses, so the rules cannot drift.
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  return (
    // noValidate: turn off the browser's own popups; Zod's messages are shown instead.
    // handleSubmit validates first and only calls our function with valid values.
    // method="post": if someone submits before React has loaded, the browser sends a plain HTML
    // form. The default (GET) would put the password in the URL and the browser history.
    <form method="post" noValidate onSubmit={handleSubmit((values) => login.mutate(values))} className="flex flex-col gap-5">
      {login.isError && <FormAlert>{getErrorMessage(login.error)}</FormAlert>}

      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        error={errors.email?.message}
        {...register('email')}
      />
      <PasswordField
        label="Password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />

      <Button type="submit" disabled={login.isPending} className="mt-1 w-full">
        {login.isPending ? 'Logging in…' : 'Log in'}
      </Button>
    </form>
  );
}
