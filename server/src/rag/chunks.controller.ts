import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq } from 'drizzle-orm';
import { chunkIdSchema, type ChunkSourceDto, type PublicUser } from 'core';
import type { Database } from '../db/db.module.ts';
import { chunks, documents } from '../db/schema.ts';

// GET /api/chunks/:id: the text behind a citation (FR-10). The chat answer carries chunk ids; the
// source panel asks for the text when the student clicks a [p.N] tag.
@Controller('chunks')
export class ChunksController {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  @Get(':id')
  async get(@CurrentUser() user: PublicUser, @Param('id', { schema: chunkIdSchema }) id: string): Promise<ChunkSourceDto> {
    const [row] = await this.db
      .select({
        id: chunks.id,
        documentId: chunks.documentId,
        documentTitle: documents.title,
        pageStart: chunks.pageStart,
        pageEnd: chunks.pageEnd,
        text: chunks.text,
      })
      .from(chunks)
      .innerJoin(documents, eq(documents.id, chunks.documentId))
      // Another user's chunk is a 404, like one that does not exist (NFR-9).
      .where(and(eq(chunks.id, id), eq(documents.userId, user.id)))
      .limit(1);
    if (!row) throw new NotFoundException('Source not found');
    return row;
  }
}
