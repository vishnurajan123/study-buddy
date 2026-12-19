import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk, StorageFileNotFoundError } from '@nestjs/storage';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';
import { EmbeddingService } from '../embeddings/embedding.service.ts';
import { chunks, documents, topics, type Document } from '../db/schema.ts';
import type { TopicResult } from '../topics/grouping.ts';
import { isReferenceList } from './reference-list.ts';
import { TopicsService } from '../topics/topics.service.ts';
import { chunkPages } from './chunk.ts';
import { hasText, removeRepeatedLines } from './clean.ts';
import { UnreadableDocumentError, extractPages } from './extract.ts';

// Turns one uploaded document into chunks and topics and sets its status (FR-4 to FR-6, FR-8):
//
//   processing --(text found)------> ready   (+ pageCount, emptyPages, chunks with embeddings, topics)
//              \-(no text / broken)-> failed  (+ error: a sentence for the student)
//
// Runs inside the queue worker (ingestion.processor.ts), never inside an HTTP request.
@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly files: StorageDisk,
    private readonly embeddings: EmbeddingService,
    private readonly topicsService: TopicsService,
  ) {}

  async process(documentId: string): Promise<void> {
    const started = Date.now();
    const [doc] = await this.db.select().from(documents).where(eq(documents.id, documentId));
    if (!doc) {
      this.logger.log(`Document ${documentId} was deleted before processing; nothing to do`);
      return;
    }

    const file = await this.readFile(doc);
    if (!file) return;

    let pages: string[];
    try {
      pages = await extractPages(file, doc.source);
    } catch (err) {
      if (err instanceof UnreadableDocumentError) return this.markFailed(doc.id, err.message);
      throw err; // unexpected: let the queue retry
    }

    if (doc.source === 'pdf') pages = removeRepeatedLines(pages);
    const emptyPages = pages.flatMap((text, i) => (hasText(text) ? [] : [i + 1])); // 1-based page numbers
    if (emptyPages.length === pages.length) return this.markFailed(doc.id, noTextMessage(doc));

    // Chunks are sized in the embedding model's own tokens, so each fits what it can read.
    const countTokens = await this.embeddings.tokenCounter();
    const drafts = chunkPages(
      pages.map((text, i) => ({ page: i + 1, text })).filter((p) => hasText(p.text)),
      { countTokens },
    );

    // The slow part: one vector per chunk, computed before the transaction so the database is not
    // kept waiting.
    const embedStarted = Date.now();
    const vectors = await this.embeddings.embed(drafts.map((c) => c.text));
    const embedMs = Date.now() - embedStarted;

    // Topics: one call to the language model (a network call, so also outside the transaction).
    // Reference lists are left out (reference-list.ts): they get no topic, so no cards or quiz
    // questions, but they are saved and searchable like every other chunk.
    const study = drafts.flatMap((c, i) => (isReferenceList(c.text) ? [] : [i]));
    const topicsStarted = Date.now();
    const grouping = study.length
      ? await this.groupIntoTopics(doc, study.map((i) => drafts[i]!), study.map((i) => vectors[i]!))
      : null;
    const topicsMs = Date.now() - topicsStarted;
    // Our own ids, so each chunk can point at its topic in the same INSERT.
    const topicIds = grouping?.topics.map(() => randomUUID()) ?? [];
    // Chunk index -> topic id. grouping.chunkTopic is in the order of `study`, not of `drafts`.
    const topicOf = new Map(grouping ? study.map((chunk, k) => [chunk, topicIds[grouping.chunkTopic[k]!]!]) : []);

    // One transaction: the chunks and the "ready" status are saved together or not at all.
    // Deleting old chunks first makes a retried job safe to run twice.
    const saved = await this.db.transaction(async (tx) => {
      // The student may delete the document while we were busy. Lock its row (FOR UPDATE): a delete
      // that arrives now waits until we commit, then removes the chunks with it (cascade). A delete
      // that came first leaves no row, and there is nothing to save.
      const [stillThere] = await tx
        .select({ id: documents.id })
        .from(documents)
        .where(eq(documents.id, doc.id))
        .for('update');
      if (!stillThere) return false;

      await tx.delete(chunks).where(eq(chunks.documentId, doc.id));
      await tx.delete(topics).where(eq(topics.documentId, doc.id));
      if (grouping) {
        await tx.insert(topics).values(grouping.topics.map((t, i) => ({ id: topicIds[i]!, documentId: doc.id, position: i, ...t })));
      }
      for (let i = 0; i < drafts.length; i += 500) {
        // Batches: one INSERT with thousands of rows can exceed Postgres's limit on query parameters.
        await tx.insert(chunks).values(drafts.slice(i, i + 500).map((c, j) => ({
            ...c,
            documentId: doc.id,
            embedding: vectors[i + j]!,
            topicId: topicOf.get(i + j) ?? null,
          })),);
      }
      await tx
        .update(documents)
        .set({ status: 'ready', pageCount: pages.length, emptyPages, error: null })
        .where(eq(documents.id, doc.id));
      return true;
    });
    if (!saved) {
      this.logger.log(`Document ${doc.id} was deleted during processing; nothing saved`);
      return;
    }

    // NFR-5 asks for job timing logs: a 50-page PDF should be ready within 2 minutes.
    this.logger.log(
      `Processed "${doc.title}" (${doc.id}): ${pages.length} pages, ${emptyPages.length} empty, ` +
        `${drafts.length} chunks (${drafts.length - study.length} reference list), ${topicIds.length} topics in ${Date.now() - started} ms ` +
        `(embedding ${embedMs} ms, topics ${topicsMs} ms)`,
    );
  }

  // Topics are worth having but not worth losing the document over: if every model fails (quota
  // used up everywhere, no network), the document is still ready for search, without topics.
  // The worker log says why. Retrying the whole job would only spend more quota on the same error.
  private async groupIntoTopics(doc: Document, drafts: { text: string; pageStart: number; pageEnd: number }[], vectors: number[][]): Promise<TopicResult | null> {
    try {
      return await this.topicsService.group(doc.title, drafts, vectors);
    } catch (err) {
      this.logger.warn(`No topics for "${doc.title}" (${doc.id}): ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  async markFailed(documentId: string, message: string): Promise<void> {
    await this.db.update(documents).set({ status: 'failed', error: message }).where(eq(documents.id, documentId));
    this.logger.warn(`Document ${documentId} failed: ${message}`);
  }

  private async readFile(doc: Document): Promise<Buffer | undefined> {
    try {
      return await this.files.getBuffer(doc.filePath);
    } catch (err) {
      if (err instanceof StorageFileNotFoundError) {
        await this.markFailed(doc.id, 'The uploaded file is missing. Upload it again.');
        return undefined;
      }
      throw err;
    }
  }
}

// FR-6. The PDF wording is the Figma screen's.
function noTextMessage(doc: Document): string {
  return doc.source === 'pdf'
    ? 'No selectable text found. Upload a text-based PDF or paste the notes instead.'
    : 'This file has no text in it.';
}
