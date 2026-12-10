import { Module } from '@nestjs/common';
import { EmbeddingService } from './embedding.service.ts';

// The local embedding model (bge-small-en-v1.5). Used by ingestion (chunks) now and by search
// (questions) in Phase 4. One instance for the app, so the model is loaded once.
@Module({
  providers: [EmbeddingService],
  exports: [EmbeddingService],
})
export class EmbeddingsModule {}
