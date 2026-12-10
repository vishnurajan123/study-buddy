import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import type { PublicUser } from 'core';
import { UsersService, toPublicUser } from '../users/users.service.ts';

// Checks "Authorization: Bearer <token>" on every request that is not @Public().
// JwtBearerProvider (from the library) already verifies the signature and the expiry;
// we only turn the token's subject (sub = user id) into a user. Returning null means 401.
@Injectable()
export class JwtAuth extends JwtBearerProvider<PublicUser> {
  constructor(
    private readonly users: UsersService,
    registry: AuthenticationRegistry,
  ) {
    super({ realm: 'studybuddy' }); // realm: shown in the WWW-Authenticate header of a 401
    registry.registerProvider(this); // tell the global guard to use this provider
  }

  protected async validate({ sub }: JwtClaims): Promise<PublicUser | null> {
    if (!sub) return null;
    const user = await this.users.findById(sub);
    // A valid token for a deleted user is still rejected.
    return user ? toPublicUser(user) : null;
  }
}
