import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, cosineDistance, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';
import { chunks, documents } from '../db/schema.ts';
import { EmbeddingService, QUERY_PREFIX } from '../embeddings/embedding.service.ts';
import { RerankerService } from '../embeddings/reranker.service.ts';
import { reciprocalRankFusion } from './fusion.ts';

// A chunk found by search, and where it comes from.
export type Candidate = {
  id: string;
  documentId: string;
  documentTitle: string;
  pageStart: number;
  pageEnd: number;
  text: string;
  topicId: string | null;
};

// A search result: a candidate with the reranker's score (0..1, higher = answers the question better).
export type SearchHit = Candidate & { score: number };

export type SearchOptions = {
  documentId?: string; // only this document; default: all the user's documents
};

// Candidates from each list (SRS 8.2: top 20 by vector similarity plus top 20 by keywords).
export const CANDIDATES_PER_LIST = 20;
// How many of the merged candidates the reranker reads: ~124 ms each on a laptop CPU, and the
// first word of an answer should appear within 3 s (NFR-4). On the eval set, reranking the top 10
// found the same pages as reranking all ~29.
export const RERANK_CANDIDATES = 10;

// Finds the chunks of the user's notes that answer a question: the "R" (retrieval) of RAG.
//
//   question -> vector search (top 20)  \
//                                         RRF merge -> top 10 -> reranker -> best first
//   question -> keyword search (top 20) /
//
// Vector search finds excerpts with the same *meaning* even in other words; keyword search finds
// exact terms the embedding model handles poorly (names, numbers, rare words like "Kidd Mine").
// The reranker then reads each candidate with the question and puts the real answers first.
@Injectable()
export class SearchService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly embeddings: EmbeddingService,
    private readonly reranker: RerankerService,
  ) {}

  // The best excerpts for a question (up to RERANK_CANDIDATES), best first.
  async search(userId: string, question: string, { documentId }: SearchOptions = {}): Promise<SearchHit[]> {
    const { fused } = await this.candidates(userId, question, documentId);
    return this.rerank(question, fused);
  }

  // The stages before reranking, separately (the eval script reports each one).
  async candidates(userId: string, question: string, documentId?: string) {
    const [vector, keyword] = await Promise.all([this.vectorSearch(userId, question, documentId), this.keywordSearch(userId, question, documentId)]);
    return { vector, keyword, fused: reciprocalRankFusion([vector, keyword]) };
  }

  // The first RERANK_CANDIDATES candidates, reordered by the reranker's score, best first.
  async rerank(question: string, candidates: Candidate[]): Promise<SearchHit[]> {
    const top = candidates.slice(0, RERANK_CANDIDATES);
    const scores = await this.reranker.score(
      question,
      top.map((c) => c.text),
    );
    return top.map((c, i) => ({ ...c, score: scores[i]! })).sort((a, b) => b.score - a.score);
  }

  // NFR-9: only the user's own documents. Chunks have no user_id; the join to documents does it.
  private filters(userId: string, documentId?: string): SQL[] {
    const filters: SQL[] = [eq(documents.userId, userId)];
    if (documentId) filters.push(eq(chunks.documentId, documentId));
    return filters;
  }

  private readonly columns = {
    id: chunks.id,
    documentId: chunks.documentId,
    documentTitle: documents.title,
    pageStart: chunks.pageStart,
    pageEnd: chunks.pageEnd,
    text: chunks.text,
    topicId: chunks.topicId,
  };

  private async vectorSearch(userId: string, question: string, documentId?: string): Promise<Candidate[]> {
    // bge models want this prefix on search questions (not on the chunks): it was trained that way.
    const [vector] = await this.embeddings.embed([QUERY_PREFIX + question]);
    // `<=>` in SQL: pgvector's cosine distance operator. ORDER BY it + LIMIT = "the nearest N".
    const distance = cosineDistance(chunks.embedding, vector!);
    return this.db.transaction(async (tx) => {
      // The HNSW index finds the nearest vectors among ALL users' chunks, then the WHERE removes
      // other users' ones. By default it looks at only ~40 candidates, so a user with a few chunks
      // among many could get fewer results, or none. Iterative scan (pgvector 0.8+) keeps searching
      // the index until LIMIT rows pass the filter. SET LOCAL lasts until the transaction ends.
      await tx.execute(sql`set local hnsw.iterative_scan = strict_order`);
      return tx
        .select(this.columns)
        .from(chunks)
        .innerJoin(documents, eq(documents.id, chunks.documentId))
        .where(and(...this.filters(userId, documentId)))
        .orderBy(asc(distance))
        .limit(CANDIDATES_PER_LIST);
    });
  }

  // Postgres full-text search on chunks.tsv (GIN index, migration 0006).
  private async keywordSearch(userId: string, question: string, documentId?: string): Promise<Candidate[]> {
    // plainto_tsquery turns the question into the same normalized words as tsv, joined with AND
    // ("glycolysis & liter & mean"). A question's words are rarely ALL in one excerpt, so the ANDs
    // become ORs: any word matches, and ts_rank puts excerpts with more (and rarer) matches first.
    const query = sql`to_tsquery('english', replace(plainto_tsquery('english', ${question})::text, ' & ', ' | '))`;
    const rank = sql`ts_rank(${chunks.tsv}, ${query})`;
    return this.db
      .select(this.columns)
      .from(chunks)
      .innerJoin(documents, eq(documents.id, chunks.documentId))
      .where(and(...this.filters(userId, documentId), sql`${chunks.tsv} @@ ${query}`))
      .orderBy(desc(rank))
      .limit(CANDIDATES_PER_LIST);
  }
}
