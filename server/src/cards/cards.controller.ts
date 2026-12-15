import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  cardIdSchema,
  cardsQuerySchema,
  createCardSchema,
  topicIdSchema,
  updateCardSchema,
  type CardDto,
  type CreateCardInput,
  type PublicUser,
  type UpdateCardInput,
} from 'core';
import { CardsService } from './cards.service.ts';

const id = { schema: cardIdSchema };

// /api/cards (FR-16). No @Public(): every route needs a token.
@Controller('cards')
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  // GET /api/cards?topicId=... : @Query({ schema }) validates the whole query string.
  @Get()
  list(@CurrentUser() user: PublicUser, @Query({ schema: cardsQuerySchema }) query: { topicId: string }): Promise<CardDto[]> {
    return this.cards.list(user.id, query.topicId);
  }

  @Post()
  create(@CurrentUser() user: PublicUser, @Body({ schema: createCardSchema }) body: CreateCardInput): Promise<CardDto> {
    return this.cards.create(user.id, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: PublicUser,
    @Param('id', id) cardId: string,
    @Body({ schema: updateCardSchema }) body: UpdateCardInput,
  ): Promise<CardDto> {
    return this.cards.update(user.id, cardId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: PublicUser, @Param('id', id) cardId: string): Promise<void> {
    return this.cards.remove(user.id, cardId);
  }

  @Post(':id/report')
  @HttpCode(200) // nothing is created: the card is marked
  report(@CurrentUser() user: PublicUser, @Param('id', id) cardId: string): Promise<CardDto> {
    return this.cards.report(user.id, cardId);
  }
}

// POST /api/topics/:id/cards/generate (FR-15). Lives here, beside the queue it feeds.
// 202 Accepted: queued, not done. GET /api/topics/:id shows cardsStatus going to 'ready' or 'failed'.
@Controller('topics')
export class TopicCardsController {
  constructor(private readonly cards: CardsService) {}

  @Post(':id/cards/generate')
  @HttpCode(202)
  async generate(@CurrentUser() user: PublicUser, @Param('id', { schema: topicIdSchema }) topicId: string): Promise<{ cardsStatus: 'generating' }> {
    await this.cards.requestGeneration(user.id, topicId);
    return { cardsStatus: 'generating' };
  }
}
