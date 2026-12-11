import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, cosineDistance, eq, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';
import { chunks, documents } from '../db/schema.ts';
import { EmbeddingService, QUERY_PREFIX } from '../embeddings/embedding.service.ts';

// One search result: a chunk, where it comes from, and how close it is to the question.
export type SearchHit = {
  id: string;
  documentId: string;
  documentTitle: string;
  pageStart: number;
  pageEnd: number;
  text: string;
  topicId: string | null;
  // Cosine distance from the question: 0 = same direction (very similar), 1 = unrelated, 2 = opposite.
  distance: number;
};

export type SearchOptions = {
  documentId?: string; // only this document; default: all the user's documents
  limit?: number;
};

// Finds the chunks of the user's notes that answer a question: the "R" (retrieval) of RAG.
//
// Step 1 is vector search only: the question becomes a vector with the same model as the chunks,
// and Postgres returns the chunks whose vectors point in the closest direction. Phase 4 step 4
// adds keyword search and a reranker on top.
@Injectable()
export class SearchService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly embeddings: EmbeddingService,
  ) {}

  async search(userId: string, question: string, options: SearchOptions = {}): Promise<SearchHit[]> {
    // bge models want this prefix on search questions (not on the chunks): it was trained that way.
    const [vector] = await this.embeddings.embed([QUERY_PREFIX + question]);
    return this.vectorSearch(userId, vector!, options);
  }

  private async vectorSearch(userId: string, vector: number[], { documentId, limit = 20 }: SearchOptions): Promise<SearchHit[]> {
    // `<=>` in SQL: pgvector's cosine distance operator. ORDER BY it + LIMIT = "the nearest N".
    const distance = cosineDistance(chunks.embedding, vector);
    // NFR-9: only the user's own documents. Chunks have no user_id; the join to documents does it.
    const filters: SQL[] = [eq(documents.userId, userId)];
    if (documentId) filters.push(eq(chunks.documentId, documentId));

    return this.db.transaction(async (tx) => {
      // The HNSW index finds the nearest vectors among ALL users' chunks, then the WHERE removes
      // other users' ones. By default it looks at only ~40 candidates, so a user with a few chunks
      // among many could get fewer results, or none. Iterative scan (pgvector 0.8+) keeps searching
      // the index until LIMIT rows pass the filter. SET LOCAL lasts until the transaction ends.
      await tx.execute(sql`set local hnsw.iterative_scan = strict_order`);
      return tx
        .select({
          id: chunks.id,
          documentId: chunks.documentId,
          documentTitle: documents.title,
          pageStart: chunks.pageStart,
          pageEnd: chunks.pageEnd,
          text: chunks.text,
          topicId: chunks.topicId,
          distance: sql<number>`${distance}`.mapWith(Number),
        })
        .from(chunks)
        .innerJoin(documents, eq(documents.id, chunks.documentId))
        .where(and(...filters))
        .orderBy(asc(distance))
        .limit(limit);
    });
  }
}
