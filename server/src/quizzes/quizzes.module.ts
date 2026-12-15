import { Module } from '@nestjs/common';
import { QuizzesController } from './quizzes.controller.ts';
import { QuizzesService } from './quizzes.service.ts';

// Quizzes (FR-17, FR-18). AiService comes from the global LlmModule, the database from the global DbModule.
@Module({
  controllers: [QuizzesController],
  providers: [QuizzesService],
})
export class QuizzesModule {}
