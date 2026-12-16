import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { addAgain } from '../queue/add-again.ts';

// The "practice" queue (FR-21, Phase 6): a job per weak topic, asking for a practice quiz.
export const PRACTICE_QUEUE = 'practice';

export type PracticeJob = { topicId: string };

// One attempt: the model call already falls back across providers. The next wrong answer on the
// topic asks again anyway.
export const PRACTICE_JOB_OPTIONS = { attempts: 1, removeOnComplete: 100, removeOnFail: 500 } as const;

// Adds the job. Called after an answer that leaves a topic weak (a card review or a quiz answer).
// Whether a quiz is really needed (one waiting, one made today) is decided by the worker, which
// reads the database at that moment: the job only says "have a look at this topic".
@Injectable()
export class PracticeQueue {
  private readonly logger = new Logger(PracticeQueue.name);

  constructor(@InjectQueue(PRACTICE_QUEUE) private readonly queue: Queue<PracticeJob>) {}

  async request(topicId: string): Promise<void> {
    try {
      // The job id is the topic id: one practice job per topic at a time.
      await addAgain(this.queue, 'practice', { topicId }, topicId);
    } catch (err) {
      // Redis down: the student's answer is saved already and must not fail because of this.
      this.logger.warn(`Could not queue practice for topic ${topicId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
