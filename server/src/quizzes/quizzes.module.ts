import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PracticeProcessor } from './practice.processor.ts';
import { PRACTICE_JOB_OPTIONS, PRACTICE_QUEUE, PracticeQueue } from './practice.queue.ts';
import { PracticeService } from './practice.service.ts';
import { QuizzesController } from './quizzes.controller.ts';
import { QuizzesService } from './quizzes.service.ts';

// Quizzes (FR-17, FR-18) and practice quizzes for weak topics (FR-21, Phase 6: the "practice"
// queue and its worker). AiService comes from the global LlmModule, the database from the global
// DbModule. PracticeQueue is exported: card reviews (ReviewModule) also ask for practice.
@Module({
  imports: [BullModule.registerQueue({ name: PRACTICE_QUEUE, defaultJobOptions: PRACTICE_JOB_OPTIONS })],
  controllers: [QuizzesController],
  providers: [QuizzesService, PracticeQueue, PracticeService, PracticeProcessor],
  exports: [PracticeQueue],
})
export class QuizzesModule {}
