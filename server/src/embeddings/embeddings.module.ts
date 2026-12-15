import { Module } from '@nestjs/common';
import { EmbeddingService } from './embedding.service.ts';
import { RerankerService } from './reranker.service.ts';

// The local models: the embedding model (bge-small-en-v1.5; chunks at ingestion, questions at
// search) and the reranker (Phase 4). One instance each for the app, so each loads once.
@Module({
  providers: [EmbeddingService, RerankerService],
  exports: [EmbeddingService, RerankerService],
})
export class EmbeddingsModule {}
