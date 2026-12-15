import {
  documentDetailSchema,
  documentListSchema,
  documentSchema,
  type DocumentDetailDto,
  type DocumentDto,
  type PasteNotesInput,
  type RenameDocumentInput,
} from 'core';
import { api } from './api';

// Documents API (/api/documents). Like every service: plain async functions that throw on failure
// and check the response with the core schema.

export async function listDocuments(): Promise<DocumentDto[]> {
  const { data } = await api.get('/documents');
  return documentListSchema.parse(data);
}

// One document with its topics (FR-8).
export async function getDocument(id: string): Promise<DocumentDetailDto> {
  const { data } = await api.get(`/documents/${id}`);
  return documentDetailSchema.parse(data);
}

// A file goes as multipart/form-data, the format an HTML file form uses. With a FormData body,
// axios lets the browser set Content-Type, including the "boundary" that separates the parts.
export async function uploadDocument(file: File): Promise<DocumentDto> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post('/documents', form);
  return documentSchema.parse(data);
}

export async function pasteNotes(input: PasteNotesInput): Promise<DocumentDto> {
  const { data } = await api.post('/documents/text', input);
  return documentSchema.parse(data);
}

export async function renameDocument(id: string, input: RenameDocumentInput): Promise<DocumentDto> {
  const { data } = await api.patch(`/documents/${id}`, input);
  return documentSchema.parse(data);
}

export async function deleteDocument(id: string): Promise<void> {
  await api.delete(`/documents/${id}`);
}

// "Find topics" for a ready document that has none: queues its processing again (answers 202 with
// the document, now 'processing').
export async function findTopics(id: string): Promise<DocumentDto> {
  const { data } = await api.post(`/documents/${id}/topics`);
  return documentSchema.parse(data);
}
