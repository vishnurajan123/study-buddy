import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  cardIdSchema,
  reviewQueueQuerySchema,
  submitReviewQuerySchema,
  submitReviewSchema,
  type PublicUser,
  type ReviewQueueDto,
  type ReviewQueueQuery,
  type ReviewResultDto,
  type SubmitReviewInput,
  type SubmitReviewQuery,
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

  // POST /api/review/:cardId?tz=Asia/Kolkata { grade } : 201, a review was recorded. The time zone
  // tells a card due today from one reviewed early (extra practice), whose schedule stays.
  @Post(':cardId')
  async grade(
    @CurrentUser() user: PublicUser,
    @Param('cardId', { schema: cardIdSchema }) cardId: string,
    @Query({ schema: submitReviewQuerySchema }) query: SubmitReviewQuery,
    @Body({ schema: submitReviewSchema }) body: SubmitReviewInput,
  ): Promise<ReviewResultDto> {
    await this.timeZones.check(query.tz);
    return this.review.review(user.id, cardId, body.grade, query.tz);
  }
}
