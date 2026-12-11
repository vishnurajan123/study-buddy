import { z } from 'zod';
import { topicSchema } from './topics.ts';

// Limits from the SRS (FR-3, NFR-10). The client checks them before uploading (fast feedback);
// the server checks them again, because a request can come from anywhere, not only our UI.
export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024; // 20 MB
export const PASTE_MAX_CHARS = 200_000; // about 30,000 words

// What a document was made from. 'paste' = notes typed or pasted into the app (stored as a .txt file).
export const documentSourceSchema = z.enum(['pdf', 'docx', 'txt', 'paste']);
export type DocumentSource = z.infer<typeof documentSourceSchema>;

// The file extensions an upload may have, and the source each one becomes.
export const UPLOAD_EXTENSIONS = { '.pdf': 'pdf', '.docx': 'docx', '.txt': 'txt' } as const;

// FR-5: processing runs in the background; the UI shows which state a document is in.
export const documentStatusSchema = z.enum(['processing', 'ready', 'failed']);
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

// The :id in /api/documents/:id. A malformed id is a 400, not a database error.
export const documentIdSchema = z.uuid('Invalid document id');

// A document as the API returns it (never the storage key or the owner's id).
export const documentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  source: documentSourceSchema,
  status: documentStatusSchema,
  pageCount: z.number().int().nullable(), // null until processing has counted the pages
  error: z.string().nullable(), // why processing failed, written for the student
  emptyPages: z.array(z.number().int()), // FR-6: pages with no selectable text (1-based); [] = none
  topicCount: z.number().int(), // FR-8: 0 while processing, or if grouping into topics failed
  createdAt: z.string(), // ISO date string
});
export type DocumentDto = z.infer<typeof documentSchema>;

// Response of GET /api/documents, newest first.
export const documentListSchema = z.array(documentSchema);

// GET /documents/:id: one document with its topics (FR-8).
export const documentDetailSchema = documentSchema.extend({ topics: z.array(topicSchema) });
export type DocumentDetailDto = z.infer<typeof documentDetailSchema>;

const title = z.string().trim().min(1, 'Give it a title').max(200, 'Use at most 200 characters');

// Body of PATCH /api/documents/:id (FR-7).
export const renameDocumentSchema = z.object({ title });
export type RenameDocumentInput = z.infer<typeof renameDocumentSchema>;

// Body of POST /api/documents/text: notes pasted instead of a file (FR-3).
export const pasteNotesSchema = z.object({
  title,
  text: z
    .string()
    .trim()
    .min(1, 'Paste some notes')
    .max(PASTE_MAX_CHARS, `Use at most ${PASTE_MAX_CHARS.toLocaleString('en-GB')} characters`),
});
export type PasteNotesInput = z.infer<typeof pasteNotesSchema>;

// Text fields sent with a file upload (multipart form). The title is optional: the file name is used.
export const uploadFieldsSchema = z.object({ title: title.optional() });
export type UploadFields = z.infer<typeof uploadFieldsSchema>;
