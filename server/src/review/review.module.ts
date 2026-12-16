import { Module } from '@nestjs/common';
import { ReviewController } from './review.controller.ts';
import { ReviewService } from './review.service.ts';

// Spaced review (Phase 6). The database and the Clock come from global modules.
@Module({
  controllers: [ReviewController],
  providers: [ReviewService],
})
export class ReviewModule {}
