import { Module } from '@nestjs/common';
import { QuizzesModule } from '../quizzes/quizzes.module.ts';
import { ReviewController } from './review.controller.ts';
import { ReviewService } from './review.service.ts';

// Spaced review (Phase 6). The database and the Clock come from global modules; QuizzesModule
// gives PracticeQueue (a review that leaves a topic weak asks for a practice quiz, FR-21).
@Module({
  imports: [QuizzesModule],
  controllers: [ReviewController],
  providers: [ReviewService],
  exports: [ReviewService], // the dashboard shows the queue's counts
})
export class ReviewModule {}
