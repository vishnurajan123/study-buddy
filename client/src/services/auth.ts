import { demoStatusSchema, publicUserSchema, type DemoStatus, type LoginInput, type PublicUser, type RegisterInput } from 'core';
import { login, loginDemo, logout, register, type AuthResult } from '@/actions/auth';
import { api } from './api';

// GET /api/auth/me: the logged-in user. proxy.ts adds the token from the cookie.
export async function getMe(): Promise<PublicUser> {
  const { data } = await api.get('/auth/me');
  return publicUserSchema.parse(data);
}

// Login and register go through Server Actions (actions/auth.ts) so the token stays on the server.
// These wrappers turn the action's { ok: false } result into a thrown Error, like every other service.
export async function loginUser(input: LoginInput): Promise<PublicUser> {
  return unwrap(await login(input));
}

export async function registerUser(input: RegisterInput): Promise<PublicUser> {
  return unwrap(await register(input));
}

export async function loginDemoUser(): Promise<PublicUser> {
  return unwrap(await loginDemo());
}

// GET /api/auth/demo: whether the server has the shared demo account. Called by the login page on
// the Next.js server (no token needed).
export async function getDemoStatus(): Promise<DemoStatus> {
  const { data } = await api.get('/auth/demo');
  return demoStatusSchema.parse(data);
}

export async function logoutUser(): Promise<void> {
  await logout();
}

function unwrap(result: AuthResult): PublicUser {
  if (!result.ok) throw new Error(result.message);
  return result.user;
}
