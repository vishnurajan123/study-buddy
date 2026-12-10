'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema } from 'core';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { TextField } from '@/components/ui/text-field';
import { useRegister } from '@/hooks/mutations/use-register';
import { getErrorMessage } from '@/services/api';

export function RegisterForm() {
  const registerUser = useRegister();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(registerSchema), // same rules as POST /api/auth/register
    defaultValues: { email: '', password: '' },
  });

  return (
    // method="post": a submit before React loads must never put the password in the URL (see login-form.tsx).
    <form
      method="post"
      noValidate
      onSubmit={handleSubmit((values) => registerUser.mutate(values))}
      className="flex flex-col gap-5"
    >
      {registerUser.isError && <FormAlert>{getErrorMessage(registerUser.error)}</FormAlert>}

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
        // "new-password" tells password managers to offer a generated password here.
        autoComplete="new-password"
        hint="At least 8 characters"
        error={errors.password?.message}
        {...register('password')}
      />

      <Button type="submit" disabled={registerUser.isPending} className="mt-1 w-full">
        {registerUser.isPending ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  );
}
