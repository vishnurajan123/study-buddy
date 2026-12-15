import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { CurrentUser } from '@nestjs/authentication';
import { eq } from 'drizzle-orm';
import { topicIdSchema, type PublicUser, type TopicDetailDto } from 'core';
import type { Database } from '../db/db.module.ts';
import { topics } from '../db/schema.ts';
import { selectTopics } from './topic-queries.ts';

// /api/topics. The topic page (Phase 5) shows one topic, its document and where its cards are.
@Controller('topics')
export class TopicsController {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  @Get(':id')
  async get(@CurrentUser() user: PublicUser, @Param('id', { schema: topicIdSchema }) id: string): Promise<TopicDetailDto> {
    const [topic] = await selectTopics(this.db, user.id, eq(topics.id, id));
    if (!topic) throw new NotFoundException('Topic not found');
    return topic;
  }
}
