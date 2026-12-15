import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import type { TopicDetailDto } from 'core';
import type { Database } from '../db/db.module.ts';
import { cards, chunks, documents, topics } from '../db/schema.ts';

// Topics as the client sees them, for the documents page (all topics of a document) and the topic
// page (one topic). Always joined to documents and filtered by its user_id: another user's topic
// is simply not found (NFR-9).
//
// GROUP BY topic: one row per topic, with min/max/count over its chunks (SQL "aggregates").
// The card count is a subquery per row; $count writes table-qualified names, so "topics"."id"
// inside it means the outer row's topic.
export function selectTopics(db: Database, userId: string, where: SQL | undefined): Promise<TopicDetailDto[]> {
  return db
    .select({
      id: topics.id,
      name: topics.name,
      summary: topics.summary,
      pageStart: sql<number>`min(${chunks.pageStart})::int`,
      pageEnd: sql<number>`max(${chunks.pageEnd})::int`,
      chunkCount: sql<number>`count(${chunks.id})::int`,
      cardsStatus: topics.cardsStatus,
      cardCount: db.$count(cards, eq(cards.topicId, topics.id)),
      documentId: documents.id,
      documentTitle: documents.title,
    })
    .from(topics)
    .innerJoin(documents, eq(documents.id, topics.documentId))
    .innerJoin(chunks, eq(chunks.topicId, topics.id))
    .where(and(eq(documents.userId, userId), where))
    .groupBy(topics.id, documents.id)
    .orderBy(asc(topics.position));
}
