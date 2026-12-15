import { CHAT_QUESTION_MAX_CHARS, parseCitations, type ChatRequest } from 'core';

// Follow-up questions (FR-14, SRS 8.2 step 1). "What are its drawbacks?" means nothing to a search
// engine: "its" is in an earlier message. So before searching, a language model rewrites the last
// question into one that stands on its own ("What are the drawbacks of anaerobic respiration?").
// The first question of a chat is used as it is: there is nothing to resolve, and no model call.
// Pure functions, unit-tested in rewrite.spec.ts.

type Message = ChatRequest['messages'][number];

// Earlier messages the rewrite sees: enough for "it" and "that", without paying for a long chat.
export const REWRITE_HISTORY = 6;
// An earlier answer is cut to this many characters: its start says what it was about.
const ANSWER_PREVIEW_CHARS = 400;

export const REWRITE_INSTRUCTIONS = [
  'You turn the last question of a conversation between a student and a study tutor into a search query that stands on its own.',
  'Replace words like "it", "that", "they", "the second one" with what they refer to in the conversation. Keep the meaning and the language of the question; do not answer it.',
  'If the question already stands on its own, return it unchanged.',
  'Reply with the question only: one line, no quotes, no explanation.',
].join('\n');

// The text of a message (its text parts).
export function messageText(message: Message): string {
  return message.parts
    .filter((part) => part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n')
    .trim();
}

// Does the last question need rewriting? Only if the student asked something before it.
export function isFollowUp(messages: Message[]): boolean {
  return messages.slice(0, -1).some((m) => m.role === 'user' && messageText(m));
}

// The conversation for the rewrite model, oldest first, with the question to rewrite last.
//   Student: What is glycolysis?
//   Tutor: Glycolysis is the first step of ...
//   QUESTION TO REWRITE: Where does it happen?
export function rewritePrompt(messages: Message[]): string {
  const earlier = messages.slice(-1 - REWRITE_HISTORY, -1).map((m) => {
    if (m.role === 'user') return `Student: ${messageText(m)}`;
    // An answer without text is a "not in your notes" card; it still says what was asked about.
    const text = withoutCitations(messageText(m)) || '(not in the notes)';
    return `Tutor: ${text.length > ANSWER_PREVIEW_CHARS ? `${text.slice(0, ANSWER_PREVIEW_CHARS)}...` : text}`;
  });
  return `${earlier.join('\n')}\nQUESTION TO REWRITE: ${messageText(messages.at(-1)!)}`;
}

// The model's reply as a question, or undefined if it is not usable (empty, or far too long:
// then it answered instead of rewriting).
export function cleanRewrite(reply: string): string | undefined {
  const line = reply
    .trim()
    .split('\n')[0]!
    .replace(/^(QUESTION TO REWRITE|Question|Query)\s*:\s*/i, '')
    .replace(/^["'“]|["'”]$/g, '')
    .trim();
  return line && line.length <= CHAT_QUESTION_MAX_CHARS ? line : undefined;
}

// When the rewrite model fails: the previous question and this one together. Crude, but the
// keyword search and the reranker then still see what "it" was about.
export function fallbackQuery(messages: Message[]): string {
  const questions = messages.filter((m) => m.role === 'user').map(messageText).filter(Boolean);
  return questions.slice(-2).join(' ');
}

function withoutCitations(text: string): string {
  let out = text;
  for (const citation of parseCitations(text).reverse()) {
    out = out.slice(0, citation.index) + out.slice(citation.index + citation.length);
  }
  return out.replace(/\s+/g, ' ').trim();
}
