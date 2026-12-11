import { Module } from '@nestjs/common';
import { EmbeddingsModule } from '../embeddings/embeddings.module.ts';
import { TopicsService } from './topics.service.ts';

// Topics (FR-8). Grouping runs during processing (IngestionModule uses TopicsService); Phase 5
// adds the topic routes for flashcards. AiService comes from the global LlmModule.
@Module({
  imports: [EmbeddingsModule],
  providers: [TopicsService],
  exports: [TopicsService],
})
export class TopicsModule {}
