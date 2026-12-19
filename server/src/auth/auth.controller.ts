import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import {
  loginSchema,
  type DemoStatus,
  registerSchema,
  type AuthResponse,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
} from 'core';
import { AuthService } from './auth.service.ts';

// @Controller('auth'): every route here starts with /api/auth (the /api prefix comes from main.ts).
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // @Public(): no token needed (you can't have one before you register).
  // @Body({ schema }): the global StandardSchemaValidationPipe checks the body with the
  // Zod schema from core and answers 400 before this method runs if it doesn't match.
  @Public()
  @Post('register')
  register(@Body({ schema: registerSchema }) body: RegisterInput): Promise<AuthResponse> {
    return this.auth.register(body); // POST answers 201 Created by default
  }

  @Public()
  @Post('login')
  @HttpCode(200) // logging in creates nothing, so 200 instead of POST's default 201
  login(@Body({ schema: loginSchema }) body: LoginInput): Promise<AuthResponse> {
    return this.auth.login(body);
  }

  // The shared demo account (Phase 7): whether there is one, and a token for it. Public: the
  // visitor has no account. Anyone can get this token on purpose; see src/demo/demo-account.ts.
  @Public()
  @Get('demo')
  demoStatus(): Promise<DemoStatus> {
    return this.auth.demoStatus();
  }

  @Public()
  @Post('demo')
  @HttpCode(200)
  demo(): Promise<AuthResponse> {
    return this.auth.demo();
  }

  // Not @Public(): the global guard requires a valid token, and @CurrentUser() is
  // what JwtAuth.validate() returned for it.
  @Get('me')
  me(@CurrentUser() user: PublicUser): PublicUser {
    return user;
  }
}
