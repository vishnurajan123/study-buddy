import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useState } from 'react';
import { chatSourceSchema, notInNotesSchema } from 'core';
import { endSession } from '@/lib/query-client';
import { CHAT_API, readChatError, type ChatMessage } from '@/services/chat';

// The conversation on /ask. useChat() (AI SDK) keeps the messages and the request status, posts
// to /api/chat and builds the assistant message from the stream as it arrives. In RN terms: a
// custom hook around a socket, except it is one HTTP request per question.
//
// The messages live only in this hook's state: a reload starts a new chat (chats are not saved).
export function useAskChat() {
  // One transport for the life of the page. Created in useState so a re-render does not make a
  // new one. proxy.ts adds the token, like for every /api call.
  const [transport] = useState(() => new DefaultChatTransport<ChatMessage>({ api: CHAT_API }));

  return useChat<ChatMessage>({
    transport,
    // The data parts are checked with the core schemas, like every API response.
    dataPartSchemas: { sources: chatSourceSchema.array(), 'not-in-notes': notInNotesSchema },
    onError: (error) => {
      // An expired session: log out, like a 401 from any query (lib/query-client.ts).
      if (readChatError(error).status === 401) void endSession();
    },
  });
}
