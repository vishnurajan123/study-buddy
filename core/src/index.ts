// Code shared by client and server. Import from 'core', not from files inside it.
// Keep it free of React, NestJS, Drizzle and DOM/Node APIs.
export {
  authResponseSchema,
  loginSchema,
  publicUserSchema,
  registerSchema,
  type AuthResponse,
  type LoginInput,
  type PublicUser,
  type RegisterInput,
} from './auth.ts';
export {
  CHAT_QUESTION_MAX_CHARS,
  NOT_IN_NOTES_ANSWER,
  chatRequestSchema,
  chatSourceSchema,
  chunkIdSchema,
  claimBefore,
  chunkSourceSchema,
  notInNotesSchema,
  parseCitations,
  sourceForCitation,
  type ChatRequest,
  type ChatSource,
  type ChunkSourceDto,
  type Citation,
  type NotInNotes,
} from './chat.ts';
export {
  DOCUMENT_MAX_BYTES,
  PASTE_MAX_CHARS,
  UPLOAD_EXTENSIONS,
  documentDetailSchema,
  documentIdSchema,
  documentListSchema,
  documentSchema,
  documentSourceSchema,
  documentStatusSchema,
  pasteNotesSchema,
  renameDocumentSchema,
  uploadFieldsSchema,
  type DocumentDetailDto,
  type DocumentDto,
  type DocumentSource,
  type DocumentStatus,
  type PasteNotesInput,
  type RenameDocumentInput,
  type UploadFields,
} from './documents.ts';
export { healthResponseSchema, type HealthResponse } from './health.ts';
export {
  TOPICS_MAX,
  TOPICS_MIN,
  topicGroupingSchema,
  topicSchema,
  type TopicDto,
  type TopicGrouping,
} from './topics.ts';
