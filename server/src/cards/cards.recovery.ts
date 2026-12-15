import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectDrizzle } from '@nestjs/drizzle';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';
import { topics } from '../db/schema.ts';
import { CARDS_QUEUE, queueCards, type CardsJob } from './cards.queue.ts';

// On start-up, queue every topic still marked 'generating' (the app stopped mid-job, or Redis lost
// its data), like IngestionRecovery does for documents. INGESTION_RECOVERY=off turns both off
// (the e2e tests share the dev database).
@Injectable()
export class CardsRecovery implements OnApplicationBootstrap {
  private readonly logger = new Logger(CardsRecovery.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @InjectQueue(CARDS_QUEUE) private readonly queue: Queue<CardsJob>,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.get('INGESTION_RECOVERY') === 'off') return;
    const stuck = await this.db.select({ id: topics.id }).from(topics).where(eq(topics.cardsStatus, 'generating'));
    for (const { id } of stuck) await queueCards(this.queue, id);
    if (stuck.length) this.logger.log(`Queued cards for ${stuck.length} topic(s) still waiting`);
  }
}
