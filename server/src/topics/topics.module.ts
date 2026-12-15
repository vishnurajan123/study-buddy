import { Module } from '@nestjs/common';
import { EmbeddingsModule } from '../embeddings/embeddings.module.ts';
import { TopicsController } from './topics.controller.ts';
import { TopicsService } from './topics.service.ts';

// Topics (FR-8). Grouping runs during processing (IngestionModule uses TopicsService);
// GET /topics/:id serves the topic page (Phase 5). AiService comes from the global LlmModule.
@Module({
  imports: [EmbeddingsModule],
  controllers: [TopicsController],
  providers: [TopicsService],
  exports: [TopicsService],
})
export class TopicsModule {}
