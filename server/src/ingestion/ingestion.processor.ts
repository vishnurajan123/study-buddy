import { Logger } from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { IngestionService } from './ingestion.service.ts';
import { INGESTION_QUEUE, PROCESSING_FAILED_MESSAGE, type IngestionJob } from './ingestion.queue.ts';

// The worker: BullMQ calls process() for each job in the "ingestion" queue (FR-5).
//
// It runs inside the API process (a Nest provider), but outside any HTTP request: the upload
// answered long ago. Moving it to its own process later needs no change to the producer.
//
// concurrency 2: at most two documents are processed at the same time. PDF parsing (and the
// embedding model in step 3) use a lot of CPU and memory; more at once would slow the API down.
@Processor(INGESTION_QUEUE, { concurrency: 2 })
export class IngestionProcessor extends WorkerHost {
  private readonly logger = new Logger(IngestionProcessor.name);

  constructor(private readonly ingestion: IngestionService) {
    super(); // WorkerHost's constructor must run first (it is the base class)
  }

  async process(job: Job<IngestionJob>): Promise<void> {
    await this.ingestion.process(job.data.documentId);
  }

  // Called when process() threw. BullMQ retries on its own (INGESTION_JOB_OPTIONS.attempts);
  // after the last attempt nobody will try again, so tell the student it failed.
  @OnWorkerEvent('failed')
  async onFailed(job: Job<IngestionJob> | undefined, error: Error): Promise<void> {
    if (!job) return;
    const attempts = job.opts.attempts ?? 1;
    this.logger.error(`Job for document ${job.data.documentId} failed (attempt ${job.attemptsMade} of ${attempts}): ${error.stack ?? error.message}`);
    if (job.attemptsMade >= attempts) await this.ingestion.markFailed(job.data.documentId, PROCESSING_FAILED_MESSAGE);
  }
}
