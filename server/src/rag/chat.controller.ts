import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { createUIMessageStreamResponse } from 'ai';
import { chatRequestSchema, type ChatRequest, type PublicUser } from 'core';
import { ChatService } from './chat.service.ts';

// POST /api/chat: ask a question about your notes (FR-9 to FR-13). The answer streams back word by
// word (FR-12) as server-sent events, in the format useChat() reads.
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  @HttpCode(200)
  async ask(@CurrentUser() user: PublicUser, @Body({ schema: chatRequestSchema }) body: ChatRequest): Promise<Response> {
    const stream = await this.chat.answer(user.id, body);
    // A web-standard Response with a streaming body: Nest sends each chunk as it is produced.
    // keepAliveMs: a comment line every 15 s while nothing comes, so no proxy closes an idle stream.
    // no-transform: "do not modify this response" for anything in between. Without it, Next's
    // server (proxy.ts forwards /api/*) gzips the stream, and gzip waits to fill its buffer: the
    // whole answer arrived at once (measured 2026-12-11). Compression middleware skips no-transform.
    return createUIMessageStreamResponse({ stream, keepAliveMs: 15_000, headers: { 'cache-control': 'no-cache, no-transform' } });
  }
}
