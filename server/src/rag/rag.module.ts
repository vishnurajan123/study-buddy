import { Module } from '@nestjs/common';
import { EmbeddingsModule } from '../embeddings/embeddings.module.ts';
import { ChatController } from './chat.controller.ts';
import { ChatService } from './chat.service.ts';
import { ChunksController } from './chunks.controller.ts';
import { SearchService } from './search.service.ts';

// Phase 4: asking questions about your notes. RAG = retrieval-augmented generation: find the
// relevant chunks first (SearchService), then let the language model answer from them only.
@Module({
  imports: [EmbeddingsModule],
  controllers: [ChatController, ChunksController],
  providers: [ChatService, SearchService],
  exports: [SearchService],
})
export class RagModule {}
