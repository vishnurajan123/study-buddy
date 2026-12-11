import type { UIMessage } from 'ai';
import { chunkSourceSchema, type ChatSource, type ChunkSourceDto, type NotInNotes } from 'core';
import { api } from './api';

// Chat API (/api/chat, /api/chunks). The chat itself streams, so it does not go through axios:
// useChat() (hooks/use-ask-chat.ts) posts to CHAT_API with fetch and reads the stream.

export const CHAT_API = '/api/chat';

// A chat message as useChat() keeps it: role + parts. Besides text, an answer can carry the two
// data parts the server sends: `data-sources` and `data-not-in-notes` (see core/src/chat.ts).
export type ChatMessage = UIMessage<unknown, { sources: ChatSource[]; 'not-in-notes': NotInNotes }>;

// The text behind a citation (FR-10), for the source panel.
export async function getChunk(id: string): Promise<ChunkSourceDto> {
  const { data } = await api.get(`/chunks/${id}`);
  return chunkSourceSchema.parse(data);
}

// useChat() reports a failed request as an Error whose message is the response body, here our
// JSON error ({ statusCode, message }). This turns it back into a status and a readable message.
export function readChatError(error: Error): { status?: number; message: string } {
  try {
    const body = JSON.parse(error.message) as { statusCode?: number; message?: string | string[] };
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    return { status: body.statusCode, message: message ?? 'Something went wrong' };
  } catch {
    // Not JSON: the network failed, or the stream broke off.
    return { message: error.message || 'Something went wrong' };
  }
}
