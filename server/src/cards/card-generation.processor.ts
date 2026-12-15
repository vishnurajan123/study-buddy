import { Logger } from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { CardGenerationService } from './card-generation.service.ts';
import { CARDS_QUEUE, type CardsJob } from './cards.queue.ts';

// The worker for the "cards" queue. concurrency 1: Groq's free tier allows 8,000 tokens a minute
// and one topic's call uses about 5,000, so two at once would only push the second to a fallback.
@Processor(CARDS_QUEUE, { concurrency: 1 })
export class CardGenerationProcessor extends WorkerHost {
  private readonly logger = new Logger(CardGenerationProcessor.name);

  constructor(private readonly generation: CardGenerationService) {
    super();
  }

  async process(job: Job<CardsJob>): Promise<void> {
    await this.generation.generate(job.data.topicId);
  }

  // One attempt (CARDS_JOB_OPTIONS): any failure is final, so the topic shows "failed".
  @OnWorkerEvent('failed')
  async onFailed(job: Job<CardsJob> | undefined, error: Error): Promise<void> {
    if (!job) return;
    this.logger.error(`Cards for topic ${job.data.topicId} failed: ${error.message}`);
    await this.generation.markFailed(job.data.topicId);
  }
}
