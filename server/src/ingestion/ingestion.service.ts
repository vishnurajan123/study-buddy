import { Injectable, Logger } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk, StorageFileNotFoundError } from '@nestjs/storage';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';
import { chunks, documents, type Document } from '../db/schema.ts';
import { chunkPages } from './chunk.ts';
import { hasText, removeRepeatedLines } from './clean.ts';
import { UnreadableDocumentError, extractPages } from './extract.ts';

// Turns one uploaded document into chunks and sets its status (FR-4, FR-5, FR-6):
//
//   processing --(text found)------> ready   (+ pageCount, emptyPages, chunks)
//              \-(no text / broken)-> failed  (+ error: a sentence for the student)
//
// Runs inside the queue worker (ingestion.processor.ts), never inside an HTTP request.
// Steps 3 and 4 add embeddings and topics before the document becomes ready.
@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly files: StorageDisk,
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

    const drafts = chunkPages(pages.map((text, i) => ({ page: i + 1, text })).filter((p) => hasText(p.text)));

    // One transaction: the chunks and the "ready" status are saved together or not at all.
    // Deleting old chunks first makes a retried job safe to run twice.
    await this.db.transaction(async (tx) => {
      await tx.delete(chunks).where(eq(chunks.documentId, doc.id));
      for (let i = 0; i < drafts.length; i += 500) {
        // Batches: one INSERT with thousands of rows can exceed Postgres's limit on query parameters.
        await tx.insert(chunks).values(drafts.slice(i, i + 500).map((c) => ({ ...c, documentId: doc.id })));
      }
      await tx
        .update(documents)
        .set({ status: 'ready', pageCount: pages.length, emptyPages, error: null })
        .where(eq(documents.id, doc.id));
    });

    // NFR-5 asks for job timing logs: a 50-page PDF should be ready within 2 minutes.
    this.logger.log(
      `Processed "${doc.title}" (${doc.id}): ${pages.length} pages, ${emptyPages.length} empty, ` +
        `${drafts.length} chunks in ${Date.now() - started} ms`,
    );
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
