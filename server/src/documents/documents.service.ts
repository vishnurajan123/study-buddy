import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnsupportedMediaTypeException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk, type StoredUpload } from '@nestjs/storage';
import type { Queue } from 'bullmq';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { DocumentDetailDto, DocumentDto, DocumentSource, PasteNotesInput, TopicDto } from 'core';
import type { Database } from '../db/db.module.ts';
import { chunks, documents, topics, type Document } from '../db/schema.ts';
import { INGESTION_QUEUE, queueAgain, type IngestionJob } from '../ingestion/ingestion.queue.ts';
import { SOURCE_BY_TYPE, TEXT_TYPE, WRONG_TYPE_MESSAGE, baseType, titleFromFileName } from './upload.ts';

// Documents: create (upload or paste), list, rename, delete (FR-3, FR-7).
//
// Ownership (NFR-9): every query includes `user_id = <the logged-in user>`. Another user's document
// is answered with 404, exactly like one that does not exist, so ids cannot be probed.
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    // The default disk configured in app.module.ts (StorageModule): files under STORAGE_DIR.
    private readonly files: StorageDisk,
    // The "ingestion" queue (registered in IngestionModule). add() puts a job in Redis and returns
    // at once; the worker picks it up moments later.
    @InjectQueue(INGESTION_QUEUE) private readonly ingestion: Queue<IngestionJob>,
  ) {}

  async list(userId: string): Promise<DocumentDto[]> {
    // { doc: documents } selects every column of the table into a nested object, next to the count.
    const rows = await this.db
      .select({ doc: documents, topicCount: this.topicCount() })
      .from(documents)
      .where(eq(documents.userId, userId))
      .orderBy(desc(documents.createdAt));
    return rows.map(({ doc, topicCount }) => toDocumentDto(doc, topicCount));
  }

  // One document with its topics (FR-8), each with the pages its chunks come from.
  async get(userId: string, id: string): Promise<DocumentDetailDto> {
    const [row] = await this.db.select().from(documents).where(this.owned(userId, id)).limit(1);
    if (!row) throw new DocumentNotFound();
    // GROUP BY topic: one row per topic, with min/max/count over its chunks (SQL "aggregates").
    const topicRows: TopicDto[] = await this.db
      .select({
        id: topics.id,
        name: topics.name,
        summary: topics.summary,
        pageStart: sql<number>`min(${chunks.pageStart})::int`,
        pageEnd: sql<number>`max(${chunks.pageEnd})::int`,
        chunkCount: sql<number>`count(${chunks.id})::int`,
      })
      .from(topics)
      .innerJoin(chunks, eq(chunks.topicId, topics.id))
      .where(eq(topics.documentId, row.id))
      .groupBy(topics.id)
      .orderBy(asc(topics.position));
    return { ...toDocumentDto(row, topicRows.length), topics: topicRows };
  }

  // The file is already on disk when this runs: the upload interceptor stored it.
  async createFromUpload(userId: string, file: StoredUpload, title?: string): Promise<DocumentDto> {
    const source = SOURCE_BY_TYPE[baseType(file.contentType)];
    if (!source) {
      // Cannot happen while upload.ts allows only these types; kept so a change there fails loudly.
      await this.deleteFile(file.key);
      throw new UnsupportedMediaTypeException(WRONG_TYPE_MESSAGE);
    }
    return this.insert(userId, { title: title ?? titleFromFileName(file.originalname), source, filePath: file.key });
  }

  // Pasted notes are saved as a .txt file, so processing (step 2) reads every document from storage.
  async createFromText(userId: string, input: PasteNotesInput): Promise<DocumentDto> {
    const key = `${randomUUID()}.txt`;
    await this.files.put(key, input.text, { contentType: TEXT_TYPE });
    return this.insert(userId, { title: input.title, source: 'paste', filePath: key });
  }

  async rename(userId: string, id: string, title: string): Promise<DocumentDto> {
    const [row] = await this.db.update(documents).set({ title }).where(this.owned(userId, id)).returning();
    if (!row) throw new DocumentNotFound();
    return toDocumentDto(row, await this.topicCount(row.id));
  }

  // "Find topics" (FR-8) for a ready document that got none, because every model failed during
  // processing (free-tier quota used up, no network). It runs the whole processing job again: the
  // document goes back to 'processing', so the page polls, shows the badge, and recovery restarts it
  // after a crash, all as for a new upload. Re-reading and embedding take seconds; the slow part is
  // the topics call anyway.
  //
  // Processing again replaces the chunks (new ids). Safe only while nothing points at them: cards
  // and quizzes belong to topics, so a document without topics has none. That is the reason for
  // the "no topics yet" rule, not just tidiness.
  async findTopics(userId: string, id: string): Promise<DocumentDto> {
    const row = await this.db.transaction(async (tx) => {
      // FOR UPDATE: two clicks at once cannot both pass the checks; the second waits, then sees
      // 'processing'.
      const [doc] = await tx.select().from(documents).where(this.owned(userId, id)).for('update');
      if (!doc) throw new DocumentNotFound();
      if (doc.status === 'processing') throw new ConflictException('This document is still being processed.');
      if (doc.status === 'failed') throw new ConflictException('This document could not be read, so it has no topics to find.');
      if ((await tx.$count(topics, eq(topics.documentId, doc.id))) > 0) {
        throw new ConflictException('This document already has topics.');
      }
      const [updated] = await tx.update(documents).set({ status: 'processing' }).where(eq(documents.id, doc.id)).returning();
      return updated!;
    });

    try {
      await queueAgain(this.ingestion, row.id);
    } catch (err) {
      // Redis is down: put the status back, or the document would say "processing" forever.
      this.logger.error(`Could not queue document ${row.id} again: ${String(err)}`);
      await this.db.update(documents).set({ status: 'ready' }).where(eq(documents.id, row.id));
      throw new ServiceUnavailableException('Finding topics is not available right now. Try again in a minute.');
    }
    return toDocumentDto(row, 0);
  }

  // FR-7: deleting removes all derived data. The database does that with ON DELETE CASCADE
  // (chunks and topics); the file we delete ourselves.
  async remove(userId: string, id: string): Promise<void> {
    const [row] = await this.db
      .delete(documents)
      .where(this.owned(userId, id))
      .returning({ filePath: documents.filePath });
    if (!row) throw new DocumentNotFound();
    // Row first, file second: if deleting the file fails, we are left with an unused file on disk
    // (harmless) instead of a document whose file is missing (broken).
    await this.deleteFile(row.filePath);
  }

  // Saves the row (status 'processing') and queues the processing job (FR-5). The request answers
  // right away; the worker does the slow part and moves the status to 'ready' or 'failed'.
  private async insert(userId: string, values: { title: string; source: DocumentSource; filePath: string }) {
    let row: Document;
    try {
      [row] = (await this.db
        .insert(documents)
        .values({ userId, ...values })
        .returning()) as [Document];
    } catch (err) {
      // No row means nothing will ever point at the file: remove it, then report the error.
      await this.deleteFile(values.filePath);
      throw err;
    }

    try {
      // jobId = the document's id: adding the same document twice cannot create two jobs.
      await this.ingestion.add('process', { documentId: row.id }, { jobId: row.id });
    } catch (err) {
      // Redis is down. Without a job the document would say "processing" forever, so undo the upload.
      this.logger.error(`Could not queue document ${row.id}: ${String(err)}`);
      await this.db.delete(documents).where(eq(documents.id, row.id));
      await this.deleteFile(values.filePath);
      throw new ServiceUnavailableException('Uploads are not available right now. Try again in a minute.');
    }
    return toDocumentDto(row, 0); // topics come later, from the worker
  }

  private async deleteFile(key: string): Promise<void> {
    try {
      await this.files.delete(key);
    } catch (err) {
      this.logger.warn(`Could not delete stored file ${key}: ${String(err)}`);
    }
  }

  // How many topics a document has. With no id it is a subquery per row of a documents query.
  // $count writes table-qualified names ("documents"."id"); a hand-written sql`` subquery here
  // got bare "id", which inside the subquery meant topics.id, and every count was 0.
  private topicCount(documentId: string | typeof documents.id = documents.id) {
    return this.db.$count(topics, eq(topics.documentId, documentId));
  }

  // WHERE id = :id AND user_id = :userId
  private owned(userId: string, id: string) {
    return and(eq(documents.id, id), eq(documents.userId, userId));
  }
}

class DocumentNotFound extends NotFoundException {
  constructor() {
    super('Document not found');
  }
}

// The only shape of a document that leaves the server: no owner id, no storage key.
export function toDocumentDto(row: Document, topicCount: number): DocumentDto {
  return {
    id: row.id,
    title: row.title,
    source: row.source,
    status: row.status,
    pageCount: row.pageCount,
    error: row.error,
    emptyPages: row.emptyPages,
    topicCount,
    createdAt: row.createdAt.toISOString(),
  };
}
