import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import type { HealthResponse } from 'core';
import { AppService } from './app.service.ts';

// @Public() on the class: both routes stay open without a token (the client's health check uses them).
@Public()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // GET /api
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  // GET /api/health
  @Get('health')
  getHealth(): HealthResponse {
    return this.appService.getHealth();
  }
}
