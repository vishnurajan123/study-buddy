import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { PRACTICE_QUEUE, type PracticeJob } from './practice.queue.ts';
import { PracticeService } from './practice.service.ts';

// The worker for the "practice" queue. concurrency 1, like the cards worker: Groq's free tier
// allows about one generation a minute.
@Processor(PRACTICE_QUEUE, { concurrency: 1 })
export class PracticeProcessor extends WorkerHost {
  private readonly logger = new Logger(PracticeProcessor.name);

  constructor(private readonly practice: PracticeService) {
    super();
  }

  async process(job: Job<PracticeJob>): Promise<string> {
    const outcome = await this.practice.make(job.data.topicId);
    if (outcome !== 'made') this.logger.log(`No practice quiz for topic ${job.data.topicId}: ${outcome}`);
    return outcome; // kept with the finished job (BullMQ's returnvalue), handy when debugging
  }
}
