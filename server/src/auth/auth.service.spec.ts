import { ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { PasswordHasher, type TokenService } from '@nestjs/authentication';
import type { User } from '../db/schema.ts';
import type { UsersService } from '../users/users.service.ts';
import { AuthService } from './auth.service.ts';

// Unit test: AuthService alone. The database (UsersService) and token signing (TokenService)
// are replaced by fakes, so the test is fast and checks only AuthService's own logic.
describe('AuthService', () => {
  const hasher = new PasswordHasher({ logN: 10 }); // real hashing, but cheaper settings for speed
  let users: { findByEmail: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let tokens: { issue: ReturnType<typeof vi.fn> };
  let service: AuthService;
  let env: Record<string, string | undefined>;

  const makeUser = (passwordHash: string): User => ({
    id: '6f1d2a3b-0000-4000-8000-000000000001',
    email: 'ann@example.com',
    passwordHash,
    createdAt: new Date('2026-12-09T10:00:00Z'),
  });

  beforeEach(() => {
    users = { findByEmail: vi.fn(), create: vi.fn() };
    tokens = { issue: vi.fn().mockResolvedValue({ accessToken: 'signed.jwt.token', expiresIn: 3600 }) };
    env = {};
    const config = { get: (key: string) => env[key] } as unknown as ConfigService;
    service = new AuthService(users as unknown as UsersService, hasher, tokens as unknown as TokenService, config);
  });

  describe('register', () => {
    it('stores a hash (not the password) and returns a token and the public user', async () => {
      users.findByEmail.mockResolvedValue(undefined);
      users.create.mockImplementation(async (_email: string, hash: string) => makeUser(hash));

      const result = await service.register({ email: 'ann@example.com', password: 'correct horse' });

      const storedHash = users.create.mock.calls[0]![1] as string;
      expect(storedHash).not.toBe('correct horse');
      expect(await hasher.verify('correct horse', storedHash)).toBe(true);
      expect(tokens.issue).toHaveBeenCalledWith('6f1d2a3b-0000-4000-8000-000000000001', { method: 'password' });
      expect(result).toEqual({
        accessToken: 'signed.jwt.token',
        expiresIn: 3600,
        user: { id: '6f1d2a3b-0000-4000-8000-000000000001', email: 'ann@example.com', createdAt: '2026-12-09T10:00:00.000Z' },
      });
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('rejects an email that is already registered with 409', async () => {
      users.findByEmail.mockResolvedValue(makeUser('x'));
      await expect(service.register({ email: 'ann@example.com', password: 'correct horse' })).rejects.toThrow(
        ConflictException,
      );
      expect(users.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('returns a token for the right password', async () => {
      users.findByEmail.mockResolvedValue(makeUser(await hasher.hash('correct horse')));
      const result = await service.login({ email: 'ann@example.com', password: 'correct horse' });
      expect(result.accessToken).toBe('signed.jwt.token');
    });

    it('rejects a wrong password with 401', async () => {
      users.findByEmail.mockResolvedValue(makeUser(await hasher.hash('correct horse')));
      await expect(service.login({ email: 'ann@example.com', password: 'wrong pass' })).rejects.toThrow(
        UnauthorizedException,
      );
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('rejects an unknown email with the same 401 message', async () => {
      users.findByEmail.mockResolvedValue(undefined);
      await expect(service.login({ email: 'nobody@example.com', password: 'whatever1' })).rejects.toThrow(
        'Invalid email or password',
      );
    });
  });

  describe('demo', () => {
    it('is not available, and refuses, without DEMO_EMAIL', async () => {
      expect(await service.demoStatus()).toEqual({ available: false });
      await expect(service.demo()).rejects.toThrow(NotFoundException);
      expect(users.findByEmail).not.toHaveBeenCalled();
    });

    it('is not available while the demo user does not exist yet', async () => {
      env.DEMO_EMAIL = 'Demo@Example.com';
      users.findByEmail.mockResolvedValue(undefined);
      expect(await service.demoStatus()).toEqual({ available: false });
      expect(users.findByEmail).toHaveBeenCalledWith('demo@example.com');
    });

    it('issues a token for the demo user without a password', async () => {
      env.DEMO_EMAIL = 'ann@example.com';
      users.findByEmail.mockResolvedValue(makeUser('hash nobody knows the password of'));
      expect(await service.demoStatus()).toEqual({ available: true });
      const result = await service.demo();
      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.user.email).toBe('ann@example.com');
    });
  });
});
