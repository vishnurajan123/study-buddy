import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationModule, type Duration } from '@nestjs/authentication';
import { UsersModule } from '../users/users.module.ts';
import { AuthController } from './auth.controller.ts';
import { AuthService } from './auth.service.ts';
import { JwtAuth } from './jwt-auth.provider.ts';

@Module({
  imports: [
    UsersModule, // gives us UsersService
    // Registers TokenService, PasswordHasher and a GLOBAL guard: from now on every route
    // in the app needs a valid token unless it is marked @Public().
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        accessToken: {
          key: config.getOrThrow<string>('JWT_SECRET'), // HS256 secret, at least 32 bytes
          issuer: 'studybuddy-api',
          audience: 'studybuddy-api',
          ttl: config.get<Duration>('JWT_TTL', '1h'), // e.g. '15m', '1h', '1d'
        },
        // Phase 1: access tokens only. Refresh tokens need a database store; decided in Phase 2.
        refreshToken: false,
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuth],
})
export class AuthModule {}
