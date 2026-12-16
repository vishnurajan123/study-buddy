import { Module } from '@nestjs/common';
import { ReviewModule } from '../review/review.module.ts';
import { DashboardController } from './dashboard.controller.ts';
import { DashboardService } from './dashboard.service.ts';

// The Today page's data (FR-22). ReviewModule gives ReviewService: the review counts come from the
// queue itself, so the dashboard can never promise a different number of cards than it shows.
@Module({
  imports: [ReviewModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
