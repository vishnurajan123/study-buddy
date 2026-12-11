import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EmbeddingsModule } from '../embeddings/embeddings.module.ts';
import { TopicsModule } from '../topics/topics.module.ts';
import { IngestionProcessor } from './ingestion.processor.ts';
import { IngestionRecovery } from './ingestion.recovery.ts';
import { IngestionService } from './ingestion.service.ts';
import { INGESTION_JOB_OPTIONS, INGESTION_QUEUE } from './ingestion.queue.ts';

// Document processing (SRS 5.2 "IngestionModule"): the "ingestion" queue and its worker.
// Exports the queue so DocumentsModule can add jobs to it (@InjectQueue(INGESTION_QUEUE)).
const queue = BullModule.registerQueue({ name: INGESTION_QUEUE, defaultJobOptions: INGESTION_JOB_OPTIONS });

@Module({
  imports: [queue, EmbeddingsModule, TopicsModule],
  providers: [IngestionService, IngestionProcessor, IngestionRecovery],
  exports: [queue],
})
export class IngestionModule {}
