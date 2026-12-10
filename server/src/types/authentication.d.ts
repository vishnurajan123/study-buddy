// Tells @nestjs/authentication our types (TypeScript "module augmentation"):
// - user: what JwtAuth.validate() returns, so @CurrentUser() is typed as PublicUser
// - refreshTokens: false, so TokenService.issue() is typed as returning an access token only
import type { PublicUser } from 'core';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: PublicUser;
    refreshTokens: false;
  }
}
