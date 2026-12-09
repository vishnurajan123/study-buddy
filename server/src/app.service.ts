import { Injectable } from '@nestjs/common';
import type { HealthResponse } from 'core';

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello from Study Buddy API';
  }

  getHealth(): HealthResponse {
    return { status: 'ok', service: 'api', time: new Date().toISOString() };
  }
}
