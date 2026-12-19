'use server';

// Server Actions: functions that run on the Next.js server but can be called from the browser
// like a normal async function (Next turns the call into a POST request for you).
//
// Login and register must run here, not in the browser, because the API's answer contains the
// access token. We put the token in an httpOnly cookie and send only the user back to the
// browser, so no JavaScript on the page (including an injected script) can ever read it.
// RN comparison: this cookie plays the role SecureStore plays in a React Native app.

import axios from 'axios';
import { cookies } from 'next/headers';
import {
  authResponseSchema,
  loginSchema,
  registerSchema,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
} from 'core';
import { SESSION_COOKIE } from '@/lib/config';
import { api, getErrorMessage } from '@/services/api';

// Server Actions return their errors instead of throwing them: in production Next.js replaces
// a thrown error's message with a generic one, so "Invalid email or password" would be lost.
// services/auth.ts turns { ok: false } back into a thrown Error for TanStack Query.
export type AuthResult = { ok: true; user: PublicUser } | { ok: false; message: string };

export async function login(input: LoginInput): Promise<AuthResult> {
  // Never trust the browser: it can call this action with any body, so validate again here.
  const body = loginSchema.safeParse(input);
  if (!body.success) return { ok: false, message: 'Enter a valid email and password' };
  return signIn('/auth/login', body.data);
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const body = registerSchema.safeParse(input);
  if (!body.success) return { ok: false, message: body.error.issues[0]?.message ?? 'Invalid input' };
  return signIn('/auth/register', body.data);
}

// The shared demo account (Phase 7): the API gives a token for it without a password, so there
// are no demo credentials to type, show or keep secret. Same cookie as a normal login.
export async function loginDemo(): Promise<AuthResult> {
  return signIn('/auth/demo');
}

// The browser cannot delete an httpOnly cookie itself, so logging out is a server call too.
export async function logout(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

async function signIn(path: string, body?: LoginInput | RegisterInput): Promise<AuthResult> {
  try {
    const { data } = await api.post(path, body);
    const auth = authResponseSchema.parse(data);

    (await cookies()).set(SESSION_COOKIE, auth.accessToken, {
      httpOnly: true, // invisible to document.cookie and to any script on the page
      sameSite: 'lax', // not sent on requests that other websites start (basic CSRF protection)
      secure: process.env.NODE_ENV === 'production', // HTTPS only, except on localhost in dev
      path: '/',
      maxAge: auth.expiresIn, // the cookie expires when the token does (1 hour by default)
    });

    return { ok: true, user: auth.user };
  } catch (err) {
    // No response at all = the API is not running or not reachable.
    if (axios.isAxiosError(err) && !err.response) {
      return { ok: false, message: 'Cannot reach the server. Is the API running?' };
    }
    return { ok: false, message: getErrorMessage(err) };
  }
}
