import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Queue } from 'bullmq';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { CardDto, CreateCardInput, UpdateCardInput } from 'core';
import type { Database } from '../db/db.module.ts';
import { cards, documents, topics, type Card } from '../db/schema.ts';
import { CARDS_QUEUE, queueCards, type CardsJob } from './cards.queue.ts';

// Flashcards for the API (FR-15, FR-16): ask for a topic's cards, list, add, edit, delete, report.
//
// Ownership (NFR-9): a card belongs to a topic, a topic to a document, a document to a user. Every
// query goes through that chain to documents.user_id; another user's topic or card is a 404.
@Injectable()
export class CardsService {
  private readonly logger = new Logger(CardsService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @InjectQueue(CARDS_QUEUE) private readonly queue: Queue<CardsJob>,
  ) {}

  // FR-15: queue the topic's card job. Allowed when no AI cards exist yet: the first time, after a
  // failure, or after the student deleted them all. Not while a job runs, and not twice: a second
  // set would repeat the first.
  async requestGeneration(userId: string, topicId: string): Promise<void> {
    const previous = await this.db.transaction(async (tx) => {
      // FOR UPDATE OF topics: lock only the topic row (not the document it is joined to), so two
      // clicks at once cannot both pass the checks.
      const [row] = await tx
        .select({ status: topics.cardsStatus })
        .from(topics)
        .innerJoin(documents, eq(documents.id, topics.documentId))
        .where(and(eq(topics.id, topicId), eq(documents.userId, userId)))
        .for('update', { of: topics });
      if (!row) throw new TopicNotFound();
      if (row.status === 'generating') throw new ConflictException('Cards for this topic are already being made.');
      if ((await tx.$count(cards, and(eq(cards.topicId, topicId), eq(cards.createdBy, 'ai')))) > 0) {
        throw new ConflictException('This topic already has cards.');
      }
      await tx.update(topics).set({ cardsStatus: 'generating' }).where(eq(topics.id, topicId));
      return row.status;
    });

    try {
      await queueCards(this.queue, topicId);
    } catch (err) {
      // Redis is down: put the status back, or the topic would say "generating" forever.
      this.logger.error(`Could not queue cards for topic ${topicId}: ${String(err)}`);
      await this.db.update(topics).set({ cardsStatus: previous }).where(eq(topics.id, topicId));
      throw new ServiceUnavailableException('Making cards is not available right now. Try again in a minute.');
    }
  }

  async list(userId: string, topicId: string): Promise<CardDto[]> {
    await this.ownTopic(userId, topicId);
    const rows = await this.db.select().from(cards).where(eq(cards.topicId, topicId)).orderBy(asc(cards.createdAt), asc(cards.id));
    return rows.map(toCardDto);
  }

  // FR-16: the student's own card. No excerpt behind it; a page only if they give one.
  async create(userId: string, input: CreateCardInput): Promise<CardDto> {
    await this.ownTopic(userId, input.topicId);
    const [row] = await this.db
      .insert(cards)
      .values({ topicId: input.topicId, front: input.front, back: input.back, sourcePage: input.sourcePage ?? null, createdBy: 'user' })
      .returning();
    return toCardDto(row!);
  }

  // Editing a reported card is how the student fixes it, so the report is cleared.
  async update(userId: string, id: string, input: UpdateCardInput): Promise<CardDto> {
    const [row] = await this.db.update(cards).set({ ...input, reported: false }).where(this.owned(userId, id)).returning();
    if (!row) throw new CardNotFound();
    return toCardDto(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    const [row] = await this.db.delete(cards).where(this.owned(userId, id)).returning({ id: cards.id });
    if (!row) throw new CardNotFound();
  }

  // FR-16: "report a wrong card". The card stays (Phase 6 leaves it out of review) and the reports
  // show how often the model gets cards wrong.
  async report(userId: string, id: string): Promise<CardDto> {
    const [row] = await this.db.update(cards).set({ reported: true }).where(this.owned(userId, id)).returning();
    if (!row) throw new CardNotFound();
    return toCardDto(row);
  }

  private async ownTopic(userId: string, topicId: string): Promise<void> {
    const [row] = await this.db
      .select({ id: topics.id })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .where(and(eq(topics.id, topicId), eq(documents.userId, userId)));
    if (!row) throw new TopicNotFound();
  }

  // "This card, if its topic is one of this user's": an UPDATE or DELETE cannot join, so the
  // user's topics come from a subquery: WHERE id = $1 AND topic_id IN (SELECT ...).
  private owned(userId: string, id: string) {
    const userTopics = this.db
      .select({ id: topics.id })
      .from(topics)
      .innerJoin(documents, eq(documents.id, topics.documentId))
      .where(eq(documents.userId, userId));
    return and(eq(cards.id, id), inArray(cards.topicId, userTopics));
  }
}

class TopicNotFound extends NotFoundException {
  constructor() {
    super('Topic not found');
  }
}

class CardNotFound extends NotFoundException {
  constructor() {
    super('Card not found');
  }
}

export function toCardDto(row: Card): CardDto {
  return {
    id: row.id,
    topicId: row.topicId,
    chunkId: row.chunkId,
    front: row.front,
    back: row.back,
    sourcePage: row.sourcePage,
    createdBy: row.createdBy,
    reported: row.reported,
    createdAt: row.createdAt.toISOString(),
  };
}
