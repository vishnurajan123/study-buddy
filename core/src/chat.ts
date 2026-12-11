import { z } from 'zod';

// Phase 4: asking questions about your notes (RAG chat).

export const chunkIdSchema = z.uuid('Invalid source id');

// The text behind a citation (FR-10): what the source panel shows when a [p.N] tag is clicked.
export const chunkSourceSchema = z.object({
  id: z.uuid(),
  documentId: z.uuid(),
  documentTitle: z.string(),
  pageStart: z.number().int(),
  pageEnd: z.number().int(),
  text: z.string(),
});
export type ChunkSourceDto = z.infer<typeof chunkSourceSchema>;
