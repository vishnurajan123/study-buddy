import { z } from 'zod';

// The messages below are shown to users: by the client forms and in the API's 400 responses.

// Trim + lowercase first, then check the format, so " Ann@Mail.com " and "ann@mail.com" are the same account.
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));
// 8+ for safety; 128 max so nobody can make the server hash a 10 MB "password".
const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters');

// Body of POST /api/auth/register
export const registerSchema = z.object({ email, password });
export type RegisterInput = z.infer<typeof registerSchema>;

// Body of POST /api/auth/login. Only checks the shape; whether the password is right is the server's job.
export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128, 'Use at most 128 characters'),
});
export type LoginInput = z.infer<typeof loginSchema>;

// A user as the API returns it: never the password hash. createdAt is an ISO date string in JSON.
export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  createdAt: z.string(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

// Response of register and login.
export const authResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number(), // seconds until the token expires
  user: publicUserSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

// GET /auth/demo (Phase 7): whether this server has the shared demo account, so the login page
// knows to offer "Try the demo".
export const demoStatusSchema = z.object({ available: z.boolean() });
export type DemoStatus = z.infer<typeof demoStatusSchema>;
