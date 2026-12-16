import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { dashboardQuerySchema, type DashboardDto, type DashboardQuery, type PublicUser } from 'core';
import { TimeZones } from '../common/time-zones.ts';
import { DashboardService } from './dashboard.service.ts';

// GET /api/dashboard?tz=Asia/Kolkata (FR-22). Needs a token, like every route.
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly timeZones: TimeZones,
  ) {}

  @Get()
  async get(@CurrentUser() user: PublicUser, @Query({ schema: dashboardQuerySchema }) query: DashboardQuery): Promise<DashboardDto> {
    await this.timeZones.check(query.tz); // a name Postgres cannot use is a 400, not a 500
    return this.dashboard.get(user.id, query.tz);
  }
}
