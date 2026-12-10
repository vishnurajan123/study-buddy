import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';
import { documents } from '../db/schema.ts';
import { INGESTION_QUEUE, type IngestionJob } from './ingestion.queue.ts';

// On start-up, queue every document still marked 'processing'.
//
// A document can be 'processing' with no job in Redis: it was uploaded before the queue existed,
// Redis lost its data, or the app stopped between saving the row and adding the job. Without this
// it would say "Processing" forever.
//
// Safe to run every time: the job id is the document id, and BullMQ ignores add() for an id it
// already has. That also means a *finished* job kept in Redis (removeOnComplete keeps the last 100)
// would block the new one, so a finished or failed job is removed first. A waiting or running job
// is left alone: the document is already on its way.
@Injectable()
export class IngestionRecovery implements OnApplicationBootstrap {
  private readonly logger = new Logger(IngestionRecovery.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @InjectQueue(INGESTION_QUEUE) private readonly queue: Queue<IngestionJob>,
  ) {}

  // onApplicationBootstrap: a Nest lifecycle hook, called once every module is ready.
  async onApplicationBootstrap(): Promise<void> {
    const stuck = await this.db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.status, 'processing'));
    for (const { id } of stuck) {
      const old = await this.queue.getJob(id);
      if (old && ((await old.isCompleted()) || (await old.isFailed()))) await old.remove();
      await this.queue.add('process', { documentId: id }, { jobId: id });
    }
    if (stuck.length) this.logger.log(`Queued ${stuck.length} document(s) still waiting to be processed`);
  }
}
