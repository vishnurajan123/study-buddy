import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  createQuizSchema,
  quizIdSchema,
  submitAnswerSchema,
  type AnswerResult,
  type CreateQuizInput,
  type PublicUser,
  type QuizDto,
  type QuizSummaryDto,
  type SubmitAnswerInput,
} from 'core';
import { QuizzesService } from './quizzes.service.ts';

const id = { schema: quizIdSchema };

// /api/quizzes (FR-17, FR-18). No @Public(): every route needs a token.
@Controller('quizzes')
export class QuizzesController {
  constructor(private readonly quizzes: QuizzesService) {}

  // 201 with the new quiz (questions without their answers). Waits for the model: a few seconds.
  @Post()
  create(@CurrentUser() user: PublicUser, @Body({ schema: createQuizSchema }) body: CreateQuizInput): Promise<QuizDto> {
    return this.quizzes.create(user.id, body.topicIds);
  }

  @Get()
  list(@CurrentUser() user: PublicUser): Promise<QuizSummaryDto[]> {
    return this.quizzes.list(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: PublicUser, @Param('id', id) quizId: string): Promise<QuizDto> {
    return this.quizzes.get(user.id, quizId);
  }

  // 201: an answer is created. The reply is the grade (FR-18).
  @Post(':id/answers')
  answer(
    @CurrentUser() user: PublicUser,
    @Param('id', id) quizId: string,
    @Body({ schema: submitAnswerSchema }) body: SubmitAnswerInput,
  ): Promise<AnswerResult> {
    return this.quizzes.answer(user.id, quizId, body);
  }
}
