// Code shared by client and server. Import from 'core', not from files inside it.
// Keep it free of React, NestJS, Drizzle and DOM/Node APIs.
export {
  authResponseSchema,
  loginSchema,
  publicUserSchema,
  registerSchema,
  type AuthResponse,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
} from './auth.ts';
export { healthResponseSchema, type HealthResponse } from './health.ts';
