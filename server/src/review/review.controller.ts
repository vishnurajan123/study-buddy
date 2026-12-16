import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  cardIdSchema,
  reviewQueueQuerySchema,
  submitReviewSchema,
  type PublicUser,
  type ReviewQueueDto,
  type ReviewQueueQuery,
  type ReviewResultDto,
  type SubmitReviewInput,
} from 'core';
import { TimeZones } from '../common/time-zones.ts';
import { ReviewService } from './review.service.ts';

// /api/review (FR-19 to FR-21). Every route needs a token.
@Controller('review')
export class ReviewController {
  constructor(
    private readonly review: ReviewService,
    private readonly timeZones: TimeZones,
  ) {}

  // GET /api/review/queue?tz=Asia/Kolkata : today's cards. The time zone decides where today ends.
  @Get('queue')
  async queue(@CurrentUser() user: PublicUser, @Query({ schema: reviewQueueQuerySchema }) query: ReviewQueueQuery): Promise<ReviewQueueDto> {
    await this.timeZones.check(query.tz);
    return this.review.queue(user.id, query.tz);
  }

  // POST /api/review/:cardId { grade } : 201, a review was recorded.
  @Post(':cardId')
  grade(
    @CurrentUser() user: PublicUser,
    @Param('cardId', { schema: cardIdSchema }) cardId: string,
    @Body({ schema: submitReviewSchema }) body: SubmitReviewInput,
  ): Promise<ReviewResultDto> {
    return this.review.review(user.id, cardId, body.grade);
  }
}
