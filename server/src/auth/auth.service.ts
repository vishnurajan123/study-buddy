import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import type { AuthResponse, LoginInput, RegisterInput } from 'core';
import type { User } from '../db/schema.ts';
import { UsersService, toPublicUser } from '../users/users.service.ts';

@Injectable()
export class AuthService {
  // Three dependencies, all created by Nest and passed in (dependency injection).
  constructor(
    private readonly users: UsersService,
    private readonly hasher: PasswordHasher, // scrypt password hashing, from @nestjs/authentication
    private readonly tokens: TokenService, // signs JWTs with JWT_SECRET
  ) {}

  async register({ email, password }: RegisterInput): Promise<AuthResponse> {
    if (await this.users.findByEmail(email)) {
      throw new ConflictException('Email is already registered');
    }
    // Store only the hash: a one-way, salted, deliberately slow fingerprint of the password.
    const passwordHash = await this.hasher.hash(password);
    const user = await this.users.create(email, passwordHash);
    return this.signIn(user);
  }

  async login({ email, password }: LoginInput): Promise<AuthResponse> {
    const user = await this.users.findByEmail(email);
    // verify() also runs (against a dummy hash) when the user does not exist, so an unknown
    // email takes as long as a wrong password and response times reveal nothing.
    const valid = await this.hasher.verify(password, user?.passwordHash);
    if (!user || !valid) {
      // Same message for both cases: don't tell an attacker which emails have accounts.
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.signIn(user);
  }

  private async signIn(user: User): Promise<AuthResponse> {
    // A JWT whose subject (sub) is the user id, signed with JWT_SECRET, valid for the configured ttl.
    const { accessToken, expiresIn } = await this.tokens.issue(user.id, { method: 'password' });
    return { accessToken, expiresIn, user: toPublicUser(user) };
  }
}
