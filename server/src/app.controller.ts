import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from 'core';
import { AppService } from './app.service.ts';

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
